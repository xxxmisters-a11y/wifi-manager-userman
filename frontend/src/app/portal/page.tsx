'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { QRCodeSVG } from 'qrcode.react';
import { api, API_ORIGIN } from '@/lib/api';

interface PortalInfo {
  appName: string;
  logoUrl: string;
  aboutContent: string;
  buyEnabled: boolean;
}

interface PortalProfile {
  id: string;
  name: string;
  validity: string;
  timeLimit?: string | null;
  dataLimit?: string | null;
  price: number;
  stock: number;
}

interface BuyResult {
  transactionId: string;
  referenceId: string;
  packageName: string;
  baseAmount: number;
  uniqueCode: number;
  finalAmount: number;
  qrisCode: string;
  expiresAt: string;
}

interface AiChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

interface VoucherCheck {
  code: string;
  status: string;
  profile: { name: string; validity: string; timeLimit?: string | null; dataLimit?: string | null };
  activeSession: { uptime: string | null; sessionTimeLeft: string | null; address: string | null } | null;
}

type Tab = 'buy' | 'check' | 'ai';

export default function PortalPage() {
  const [tab, setTab] = useState<Tab>('buy');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [selected, setSelected] = useState<PortalProfile | null>(null);
  const [buy, setBuy] = useState<BuyResult | null>(null);
  const [checkCode, setCheckCode] = useState('');
  const [checkResult, setCheckResult] = useState<VoucherCheck | null>(null);
  const [checkError, setCheckError] = useState('');
  const [aiMessages, setAiMessages] = useState<AiChatMsg[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [aiSending, setAiSending] = useState(false);
  const [tsMode, setTsMode] = useState(false);
  const paidShown = useRef<string | null>(null);

  const { data: info } = useQuery<PortalInfo>({
    queryKey: ['portal-info'],
    queryFn: async () => (await api.get('/portal/info')).data.data,
    retry: 3,
  });

  const { data: catalog } = useQuery<{ buyEnabled: boolean; profiles: PortalProfile[] }>({
    queryKey: ['portal-catalog'],
    queryFn: async () => (await api.get('/portal/vouchers')).data.data,
    refetchInterval: 60_000,
    retry: 3,
  });

  const disabled = info && info.buyEnabled === false;

  // Poll status pembayaran sampai PAID, lalu tampilkan kode
  const { data: status } = useQuery<{ status: string; voucherCode: string | null; profileName: string | null; validity: string | null }>({
    queryKey: ['portal-buy-status', buy?.transactionId],
    queryFn: async () => (await api.get(`/portal/buy/${buy!.transactionId}/status`)).data.data,
    enabled: !!buy,
    refetchInterval: 4_000,
  });

  useEffect(() => {
    if (status?.status === 'PAID' && status.voucherCode && paidShown.current !== buy?.transactionId) {
      paidShown.current = buy!.transactionId;
      toastPurchased(status.voucherCode);
    }
  }, [status, buy]);

  const buyMutation = useMutation({
    mutationFn: async (profile: PortalProfile) => {
      const res = await api.post('/portal/buy', {
        profileId: profile.id,
        guestName: name || undefined,
        guestPhone: phone || undefined,
      });
      return res.data.data as BuyResult;
    },
    onSuccess: (d) => setBuy(d),
    onError: (err: any) =>
      toast(err?.response?.data?.message || 'Gagal membuat transaksi'),
  });

  const check = async () => {
    setCheckError('');
    setCheckResult(null);
    try {
      const res = await api.get(`/portal/voucher/${encodeURIComponent(checkCode.trim().toUpperCase())}`);
      setCheckResult(res.data.data);
    } catch (err: any) {
      setCheckError(err?.response?.data?.message || 'Gagal memeriksa kode');
    }
  };

  function toastPurchased(code: string) {
    alert(`Pembayaran diterima! Kode voucher Anda: ${formatCode(code)}`);
  }

  const logo = info?.logoUrl
    ? info.logoUrl.startsWith('http')
      ? info.logoUrl
      : `${API_ORIGIN}${info.logoUrl}`
    : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-blue-50 to-indigo-100 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950">
      <div className="max-w-lg mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-8">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="w-16 h-16 rounded-2xl object-contain mb-2" />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center mb-2 text-white text-2xl font-bold">
              WiFi
            </div>
          )}
          <h1 className="text-2xl font-bold text-foreground">{info?.appName ?? ''}</h1>
        </div>

        {info === undefined ? (
          <CardShell>
            <p className="text-center text-muted-foreground py-8">Memuat...</p>
          </CardShell>
        ) : info === null ? (
          <CardShell>
            <p className="text-center py-8 text-muted-foreground">
              Portal sedang dinonaktifkan oleh admin.
            </p>
          </CardShell>
        ) : (
          <>
            {/* Tabs */}
            <div className="flex rounded-xl bg-white/70 dark:bg-slate-900/70 backdrop-blur border p-1 mb-4">
              {(['buy', 'check', 'ai'] as Tab[]).map((t) => (
                <button
                  key={t}
                  onClick={() => { setTab(t); setTsMode(false); setAiMessages([]); }}
                  className={`flex-1 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                    tab === t
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t === 'buy' ? 'Beli Voucher' : t === 'check' ? 'Cek Voucher' : 'Tanya AI'}
                </button>
              ))}
            </div>

            {tab === 'buy' && (
              <CardShell>
                {disabled ? (
                  <p className="text-center py-8 text-muted-foreground text-sm">
                    Pembelian online sedang dimatikan. Silakan hubungi admin.
                  </p>
                ) : (
                  <>
                    {!buy && (
                      <>
                        {info.aboutContent && (
                          <p className="text-xs text-muted-foreground text-center mb-4 whitespace-pre-line leading-relaxed">
                            {info.aboutContent}
                          </p>
                        )}
                        <div className="space-y-2 mb-4">
                          <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Nama Anda (opsional)"
                            className="w-full h-11 rounded-lg border border-input bg-background px-3 text-sm"
                            maxLength={60}
                          />
                          <input
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="No. WhatsApp (opsional)"
                            className="w-full h-11 rounded-lg border border-input bg-background px-3 text-sm"
                            inputMode="tel"
                            maxLength={20}
                          />
                        </div>
                        <div className="space-y-3">
                          {(catalog?.profiles ?? []).map((p) => {
                            const isSel = selected?.id === p.id;
                            return (
                              <button
                                key={p.id}
                                onClick={() => p.stock > 0 && setSelected(p)}
                                disabled={p.stock === 0}
                                className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                                  isSel
                                    ? 'border-blue-600 bg-blue-600/5'
                                    : 'border-border hover:border-muted-foreground/40'
                                } ${p.stock === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                              >
                                <div className="flex justify-between items-center gap-3">
                                  <div>
                                    <p className="font-bold text-foreground">{p.name}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                      aktif {p.validity}
                                      {p.timeLimit ? ` · ${p.timeLimit}` : ''}
                                      {p.dataLimit ? ` · ${p.dataLimit}` : ''}
                                    </p>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <p className="font-bold text-blue-600">
                                      Rp {p.price.toLocaleString('id-ID')}
                                    </p>
                                    <p className="text-[10px] text-muted-foreground">
                                      {p.stock > 0 ? `${p.stock} tersedia` : 'habis'}
                                    </p>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                          {(catalog?.profiles ?? []).length === 0 && (
                            <p className="text-center text-sm text-muted-foreground py-6">
                              Belum ada paket tersedia.
                            </p>
                          )}
                        </div>

                        {selected && (
                          <button
                            onClick={() => buyMutation.mutate(selected)}
                            disabled={buyMutation.isPending}
                            className="w-full mt-4 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold shadow-lg shadow-blue-600/25 disabled:opacity-60"
                          >
                            {buyMutation.isPending
                              ? 'Memproses...'
                              : `Bayar QRIS — Rp ${selected.price.toLocaleString('id-ID')}`}
                          </button>
                        )}
                      </>
                    )}

                    {buy && <PaymentPanel buy={buy} status={status ?? null} onDone={() => setBuy(null)} />}
                  </>
                )}
              </CardShell>
            )}

            {tab === 'check' && (
              <CardShell>
                <div className="flex gap-2">
                  <input
                    value={checkCode}
                    onChange={(e) => setCheckCode(e.target.value)}
                    placeholder="Ketik kode voucher..."
                    className="flex-1 h-11 rounded-lg border border-input bg-background px-3 text-sm font-mono uppercase"
                    maxLength={16}
                  />
                  <button
                    onClick={check}
                    disabled={!checkCode.trim()}
                    className="px-5 h-11 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    Cek
                  </button>
                </div>

                {checkError && (
                  <p className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg mt-3">{checkError}</p>
                )}

                {checkResult && (
                  <div className="mt-4 space-y-3">
                    <div className="p-4 rounded-xl border bg-muted/30 text-center">
                      <p className="text-xs text-muted-foreground">Kode Voucher</p>
                      <p className="text-2xl font-mono font-bold tracking-wider text-foreground mt-1">
                        {formatCode(checkResult.code)}
                      </p>
                      <span
                        className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-semibold ${
                          checkResult.status === 'AVAILABLE'
                            ? 'bg-green-100 text-green-700'
                            : checkResult.status === 'SOLD'
                              ? 'bg-blue-100 text-blue-700'
                              : checkResult.status === 'USED'
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {checkResult.status === 'AVAILABLE'
                          ? 'Belum terjual'
                          : checkResult.status === 'SOLD'
                            ? 'Belum dipakai'
                            : checkResult.status === 'USED'
                              ? 'Sudah dipakai'
                              : checkResult.status}
                      </span>
                    </div>
                    <div className="text-sm space-y-1.5 text-foreground">
                      <Row label="Paket" value={checkResult.profile.name} />
                      <Row label="Masa aktif" value={checkResult.profile.validity} />
                      {checkResult.profile.timeLimit && <Row label="Batas waktu" value={checkResult.profile.timeLimit} />}
                      {checkResult.profile.dataLimit && <Row label="Batas kuota" value={checkResult.profile.dataLimit} />}
                      {checkResult.activeSession && (
                        <>
                          <Row label="Durasi online" value={checkResult.activeSession.uptime ?? '—'} />
                          <Row label="Sisa waktu" value={checkResult.activeSession.sessionTimeLeft ?? '—'} />
                        </>
                      )}
                    </div>
                  </div>
                )}
              </CardShell>
            )}

            {tab === 'ai' && (
              <CardShell>
                <div className="flex flex-col h-[420px]">
                  <div className="flex-1 overflow-y-auto space-y-3 p-1 mb-3">
                    {aiMessages.length === 0 && (
                      <div className="text-center py-8 text-muted-foreground">
                        <p className="text-3xl mb-2">🤖</p>
                        <p className="font-medium text-foreground">Ada yang bisa dibantu?</p>
                        <p className="text-xs mt-1">Tanya harga, cara pakai voucher, atau ketik kode voucher untuk cek status.</p>
                      </div>
                    )}
                    {aiMessages.map((m, i) => (
                      <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-line ${
                            m.role === 'user'
                              ? 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white rounded-br-md'
                              : 'bg-muted rounded-bl-md text-foreground'
                          }`}
                        >
                          {m.content}
                        </div>
                      </div>
                    ))}
                    {aiSending && (
                      <div className="flex justify-start">
                        <div className="bg-muted rounded-2xl rounded-bl-md px-4 py-3">
                          <span className="inline-flex gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce" />
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce [animation-delay:0.15s]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce [animation-delay:0.3s]" />
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {!tsMode && ['Harga voucher?', 'Cara pakai voucher?', 'Paket paling murah?'].map((p) => (
                      <button
                        key={p}
                        onClick={() => setAiInput(p)}
                        className="text-[10px] px-2.5 py-1 rounded-full border text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {p}
                      </button>
                    ))}
                    {!tsMode && (
                      <button
                        onClick={() => {
                          setTsMode(true);
                          setAiMessages([]);
                          setAiInput('Internet saya tidak bisa konek');
                        }}
                        className="text-[10px] px-2.5 py-1 rounded-full border border-orange-500/40 text-orange-600 hover:bg-orange-500/10 transition-colors font-medium"
                      >
                        🛠️ Lapor Kendala Internet
                      </button>
                    )}
                    {tsMode && (
                      <span className="text-[10px] px-2.5 py-1 rounded-full bg-orange-500/10 text-orange-600 border border-orange-500/30 font-medium">
                        🛠️ Mode Troubleshooting aktif
                      </span>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const msg = aiInput.trim();
                      if (!msg || aiSending) return;
                      const history = aiMessages.slice(-4).map((m) => ({ role: m.role, content: m.content }));
                      setAiMessages((m) => [...m, { role: 'user', content: msg }]);
                      setAiInput('');
                      setAiSending(true);
                      api
                        .post(tsMode ? '/portal/troubleshoot' : '/portal/chat', { message: msg, history })
                        .then((res) => {
                          setAiMessages((m) => [...m, { role: 'assistant', content: res.data?.data?.answer ?? 'Coba lagi ya.' }]);
                        })
                        .catch((err) => {
                          setAiMessages((m) => [
                            ...m,
                            { role: 'assistant', content: err?.response?.data?.message || 'Maaf, coba lagi sebentar.' },
                          ]);
                        })
                        .finally(() => setAiSending(false));
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      placeholder="Tanya sesuatu..."
                      className="flex-1 h-11 rounded-lg border border-input bg-background px-3 text-sm"
                      maxLength={500}
                    />
                    <button
                      type="submit"
                      disabled={!aiInput.trim() || aiSending}
                      className="w-11 h-11 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold disabled:opacity-50"
                    >
                      ➤
                    </button>
                  </form>
                </div>
              </CardShell>
            )}

            <p className="text-center text-xs text-muted-foreground mt-8">
              Diperbarui otomatis · {new Date().getFullYear()}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function formatCode(code: string) {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-card border shadow-xl p-5">{children}</div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b pb-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function PaymentPanel({
  buy,
  status,
  onDone,
}: {
  buy: BuyResult;
  status: { status: string; voucherCode: string | null } | null;
  onDone: () => void;
}) {
  const paid = status?.status === 'PAID';
  const expired = status?.status === 'EXPIRED' || status?.status === 'FAILED';

  if (paid) {
    return (
      <div className="text-center py-4">
        <div className="w-14 h-14 rounded-full bg-green-500/15 flex items-center justify-center mx-auto mb-3">
          <svg viewBox="0 0 24 24" className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <p className="font-bold text-foreground">Pembayaran Diterima!</p>
        <p className="text-xs text-muted-foreground mt-1">Kode voucher Anda:</p>
        <div className="my-4 p-4 rounded-xl border-2 border-dashed border-green-500/50 bg-green-500/5">
          <p className="text-3xl font-mono font-bold tracking-widest text-green-700">
            {formatCode(status!.voucherCode!)}
          </p>
        </div>
        <button
          onClick={() => {
            navigator.clipboard.writeText(status!.voucherCode!);
            alert('Kode disalin!');
          }}
          className="w-full py-3 rounded-xl border font-semibold text-foreground mb-2"
        >
          Salin Kode
        </button>
        <button onClick={onDone} className="text-sm text-muted-foreground hover:underline">
          Beli lagi
        </button>
      </div>
    );
  }

  if (expired) {
    return (
      <div className="text-center py-4">
        <p className="font-bold text-foreground mb-2">Transaksi kedaluwarsa</p>
        <button onClick={onDone} className="w-full py-3 rounded-xl bg-blue-600 text-white font-semibold">
          Coba Lagi
        </button>
      </div>
    );
  }

  return (
    <div className="text-center py-2">
      <p className="text-sm font-medium text-foreground mb-3">
        Scan QRIS di bawah — bayar{' '}
        <span className="font-bold">
          Rp {buy.finalAmount.toLocaleString('id-ID')}
        </span>
      </p>
      <div className="inline-block bg-white p-4 rounded-2xl shadow border mb-3">
        <QRCodeSVG value={buy.qrisCode} size={190} level="M" />
      </div>
      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground mb-3">
        <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
        Menunggu pembayaran...
      </div>
      <button
        onClick={() => {
          navigator.clipboard.writeText(String(buy.finalAmount));
          alert('Nominal disalin!');
        }}
        className="text-xs text-blue-600 hover:underline"
      >
        Salin nominal: Rp {buy.finalAmount.toLocaleString('id-ID')}
      </button>
      <p className="text-[10px] text-muted-foreground mt-3">
        Ref: {buy.referenceId} · berlaku sampai{' '}
        {new Date(buy.expiresAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
      </p>
    </div>
  );
}
