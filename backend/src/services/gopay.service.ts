import { env } from '../config/env';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

interface QrisResult {
  qris_id: string;
  qris_code: string;
  amount: number;
  expires_in: string;
}

interface PaymentResult {
  paid: boolean;
  transaction?: { transaction_id: string; amount: number; time: string };
  message?: string;
}

class GoPayService {
  private base = env.GOPAY_GATEWAY_URL;
  private key = env.GOPAY_GATEWAY_API_KEY;

  private async request<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    const url = new URL(`${this.base}${path}`);
    url.searchParams.set('api_key', this.key);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

    const res = await fetch(url.toString(), {
      // Gateway tak responsif tidak boleh menggantung request (portal publik)
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json()) as any;
    if (!json.success) {
      logger.error({ path, params, json }, 'GoPay request failed');
      throw new AppError(json.message ?? 'GoPay request gagal', 502);
    }
    return json as T;
  }

  async tokenStatus(): Promise<'valid' | 'invalid'> {
    const r = await this.request<{ data: { token_status: string } }>('/token-status');
    return r.data.token_status as 'valid' | 'invalid';
  }

  async createQris(amount: number): Promise<QrisResult> {
    // unique=false: nominal QRIS WAJIB persis finalAmount dari backend
    // (backend sudah menambah kode unik sendiri; gateway v2 menambah offset
    // unik sendiri bila unique=true, sehingga check-payment by amount tidak cocok)
    const r = await this.request<{ data: QrisResult }>('/create-qris', { amount, unique: 'false' });
    return r.data;
  }

  async checkPayment(amount: number, timeoutMs = 300_000, tolerance = 0): Promise<PaymentResult> {
    const url = new URL(`${this.base}/check-payment`);
    url.searchParams.set('amount', String(amount));
    url.searchParams.set('timeout', String(timeoutMs));
    url.searchParams.set('tolerance', String(tolerance));
    url.searchParams.set('api_key', this.key);

    const controller = new AbortController();
    // Tambahkan buffer 15 detik dari timeout gateway agar request tidak menggantung selamanya
    const t = setTimeout(() => controller.abort(), timeoutMs + 15_000);

    try {
      const res = await fetch(url.toString(), { signal: controller.signal });
      const json = (await res.json()) as any;
      if (!json.success) throw new AppError(json.message ?? 'checkPayment gagal', 502);
      return json as PaymentResult;
    } catch (err: any) {
      if (err.name === 'AbortError') {
        logger.warn({ amount }, 'GoPay checkPayment timeout (abort)');
        return { paid: false, message: 'Timeout waiting for payment' };
      }
      
      // Tangani error koneksi transient (undici/Node.js fetch)
      // Lempar kembali agar BullMQ bisa melakukan retry (attempts: 3)
      if (
        err.message?.includes('fetch failed') ||
        err.cause?.code === 'UND_ERR_SOCKET' ||
        err.cause?.code === 'ECONNRESET'
      ) {
        logger.warn({ amount, err: err.message }, 'GoPay checkPayment connection error, will retry');
        throw err; 
      }
      throw err;
    } finally {
      clearTimeout(t);
    }
  }

  async listTransactions(days = 1, size = 50) {
    const r = await this.request<{
      data: Array<{ time: string; amount: string; transaction_id?: string }>;
    }>('/transactions', { days, size });
    return r.data;
  }

  // Parse "Rp1.123" atau "Rp 25.053" → 25053
  parseAmountString(s: string): number {
    const cleaned = s.replace(/[^\d]/g, '');
    return parseInt(cleaned, 10) || 0;
  }
}

export const gopayService = new GoPayService();