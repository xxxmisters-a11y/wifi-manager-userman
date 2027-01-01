import { prisma } from '../config/database';

/**
 * Pengaturan aplikasi tersimpan sebagai key-value di tabel AppSetting.
 * Nilai default ada di kode — tabel boleh kosong — sehingga setting baru
 * langsung tersedia tanpa migrasi data.
 */

export const SETTING_DEFAULTS = {
  appName: 'WiFi Express',
  businessPhone: '',
  // Path publik logo bisnis (di-upload admin), kosong = pakai ikon default
  logoUrl: '',
  // Path publik gambar background kartu voucher (di-upload admin), kosong = gradien warna per profil
  voucherBgUrl: '',
  // Kartu cetak voucher: komponen & isi yang bisa diatur admin
  voucherLoginUrl: '',
  voucherWarningText: 'Pastikan perangkat sudah terhubung ke hotspot sebelum Login',
  voucherShowPrice: true,
  voucherShowDuration: true,
  voucherShowLogin: true,
  voucherShowWarning: true,
  voucherShowCs: true,
  voucherShowDate: true,
  voucherShowBadge: true,
  voucherShowLogo: true,
  // Konten halaman "Tentang" untuk customer & reseller
  aboutContent:
    'WiFi Express adalah penyedia layanan internet dengan sistem voucher hotspot dan langganan PPPoE.\n\nUntuk bantuan, hubungi admin melalui kontak yang tertera.',
  // Minimal top up saldo reseller (rupiah)
  minTopupAmount: 10000,
  // Ambang peringatan stok voucher menipis (per profil; 0 = alert mati)
  lowStockThreshold: 10,
  // Umur transaksi QRIS sebelum expired (menit)
  qrisActiveMinutes: 5,
  // Umur transaksi tunai sebelum expired (hari)
  cashExpiresDays: 7,
  // Berapa hari sebelum jatuh tempo reminder PPPoE dikirim
  pppoeReminderDays: 3,
  // Fitur live chat bisa dimatikan total oleh admin
  chatEnabled: true,
  // Pembersihan voucher terpakai dari router (record DB tetap untuk laporan)
  voucherCleanupEnabled: true,
  voucherCleanupDays: 30,
  // Gateway WhatsApp wa-express — URL, session ID, dan API key dari service wa-express
  whatsappEnabled: false,
  whatsappUrl: 'http://127.0.0.1:3000',
  whatsappSession: 'GnetAssistant',
  whatsappApiKey: '',
  // Alias lama dipertahankan agar instalasi existing tetap terbaca saat migrasi
  wahaEnabled: false,
  wahaUrl: 'http://127.0.0.1:3000',
  wahaSession: 'default',
  wahaApiKey: '',
  // Tagihan PPPoE: dibuat berapa hari sebelum jatuh tempo
  invoiceGenerateDays: 7,
  // Langganan PPPoE lewat jatuh tempo berapa hari lalu dihentikan otomatis (0 = mati)
  pppoeAutoTerminateDays: 30,
  // Maksimal pengingat WA per tagihan PENDING (0 = tanpa batas)
  invoiceMaxReminders: 4,
  // Portal publik untuk pengguna WiFi (tanpa akun)
  portalEnabled: false,
  portalBuyEnabled: true,
  // AI assistant (OpenAI/Anthropic compatible — endpoint & key bisa disesuaikan)
  aiEnabled: false,
  aiProvider: 'openai',
  aiBaseUrl: 'https://api.openai.com/v1',
  aiApiKey: '',
  aiModel: 'gpt-4o-mini',
  // 2FA admin: OTP WhatsApp setelah password benar (butuh nomor HP admin + gateway aktif)
  admin2faEnabled: false,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

/**
 * Konfigurasi WhatsApp yang efektif. Field baru wa-express diprioritaskan;
 * alias waha* hanya fallback untuk database lama.
 */
export function getWhatsAppConfig(
  all: Record<string, string | number | boolean>
): { enabled: boolean; url: string; session: string; apiKey: string } {
  const cfg = {
    enabled: all.whatsappEnabled === true,
    url: String(all.whatsappUrl || 'http://127.0.0.1:3000'),
    session: String(all.whatsappSession || 'default'),
    apiKey: String(all.whatsappApiKey || ''),
  };
  return cfg;
}

const CACHE_TTL_MS = 30_000;
let cache: { data: Record<string, string>; expiresAt: number } | null = null;

function castValue(key: SettingKey, raw: string): string | number | boolean {
  const defaultValue = SETTING_DEFAULTS[key];
  if (typeof defaultValue === 'number') return Number(raw);
  if (typeof defaultValue === 'boolean') return raw === 'true';
  return raw;
}

export const settingsService = {
  /** Semua setting (default dioverride nilai DB), sudah diketik */
  async getAll(): Promise<Record<SettingKey, string | number | boolean>> {
    let rows: Array<{ key: string; value: string }>;
    if (cache && cache.expiresAt > Date.now()) {
      rows = Object.entries(cache.data).map(([key, value]) => ({ key, value }));
    } else {
      rows = await prisma.appSetting.findMany();
      cache = {
        data: Object.fromEntries(rows.map((r) => [r.key, r.value])),
        expiresAt: Date.now() + CACHE_TTL_MS,
      };
    }

    const result = { ...SETTING_DEFAULTS } as Record<SettingKey, string | number | boolean>;
    for (const row of rows) {
      if (row.key in SETTING_DEFAULTS) {
        result[row.key as SettingKey] = castValue(row.key as SettingKey, row.value);
      }
    }
    // Migrasi baca: instalasi lama yang hanya punya waha* langsung mendapat
    // konfigurasi wa-express tanpa menulis ulang DB secara otomatis.
    const newKeysPresent = rows.some((row) =>
      ['whatsappEnabled', 'whatsappUrl', 'whatsappSession', 'whatsappApiKey'].includes(row.key)
    );
    if (!newKeysPresent) {
      result.whatsappEnabled = result.wahaEnabled;
      result.whatsappUrl = result.wahaUrl;
      result.whatsappSession = result.wahaSession;
      result.whatsappApiKey = result.wahaApiKey;
    }
    return result;
  },

  async getNumber(key: SettingKey): Promise<number> {
    const all = await this.getAll();
    const value = all[key];
    const num = Number(value);
    return Number.isFinite(num) ? num : Number(SETTING_DEFAULTS[key]);
  },

  async getString(key: SettingKey): Promise<string> {
    const all = await this.getAll();
    return String(all[key]);
  },

  /** Update sebagian setting; cache langsung dikosongkan */
  async update(input: Partial<Record<SettingKey, string | number | boolean>>) {
    const entries = Object.entries(input).filter(
      ([key]) => key in SETTING_DEFAULTS
    ) as Array<[SettingKey, string | number | boolean]>;

    await prisma.$transaction(
      entries.map(([key, value]) =>
        prisma.appSetting.upsert({
          where: { key },
          update: { value: String(value) },
          create: { key, value: String(value) },
        })
      )
    );

    cache = null;
    return this.getAll();
  },
};
