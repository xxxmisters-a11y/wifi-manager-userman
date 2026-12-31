'use client';

import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAppName, useAppLogo } from '@/hooks/useAppName';
import { formatDate } from '@/lib/utils';
import { Loader2, Printer, ArrowLeft, Store } from 'lucide-react';
import { useState } from 'react';

interface PrintableVoucher {
  id: string;
  code: string;
  status: string;
  profileId: string;
  createdAt: string;
  profile: {
    name: string;
    priceCustomer: string;
    validity: string;
    timeLimit?: string | null;
    dataLimit?: string | null;
  };
}

interface PrintSettings {
  businessPhone: string;
  voucherBgUrl: string;
  voucherLoginUrl: string;
  voucherWarningText: string;
  voucherShowPrice: boolean;
  voucherShowDuration: boolean;
  voucherShowLogin: boolean;
  voucherShowWarning: boolean;
  voucherShowCs: boolean;
  voucherShowDate: boolean;
  voucherShowBadge: boolean;
  voucherShowLogo: boolean;
}

/**
 * Warna kartu ditentukan oleh PROFIL voucher (hash stabil): profil yang
 * sama selalu dapat warna yang sama, profil berbeda cenderung warna beda.
 * Palet gelap modern (gradien + aksen terang).
 */
function colorForProfile(profileId: string): number {
  let h = 0;
  for (let i = 0; i < profileId.length; i++) {
    h = (h * 31 + profileId.charCodeAt(i)) >>> 0;
  }
  return h % 8;
}

/** Format kode jadi kelompok 4: S3TTSVZQ → S3TT-SVZQ */
function prettyCode(code: string) {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

function VoucherPrintContent() {
  const [marking, setMarking] = useState(false);
  const searchParams = useSearchParams();
  const batchId = searchParams.get('batchId') ?? '';
  const codeParam = searchParams.get('code') ?? '';
  const appName = useAppName();
  const logo = useAppLogo();

  const { data: vouchers, isLoading } = useQuery({
    queryKey: ['print-vouchers', batchId, codeParam],
    queryFn: async () => {
      // R6: cetak satuan berdasarkan kode voucher
      if (codeParam) {
        const res = await api.get(`/vouchers/by-code/${encodeURIComponent(codeParam)}`);
        return [res.data.data] as PrintableVoucher[];
      }
      const res = await api.get(`/vouchers/batches/${batchId}/vouchers`);
      return res.data.data as PrintableVoucher[];
    },
    enabled: !!batchId || !!codeParam,
  });

  const { data: settings } = useQuery({
    queryKey: ['print-settings'],
    queryFn: async () => {
      const res = await api.get('/admin/settings');
      return res.data.data as PrintSettings;
    },
  });

  const show = {
    price: settings?.voucherShowPrice !== false,
    duration: settings?.voucherShowDuration !== false,
    login: settings?.voucherShowLogin !== false && !!settings?.voucherLoginUrl,
    warning: settings?.voucherShowWarning !== false && !!settings?.voucherWarningText,
    cs: settings?.voucherShowCs !== false && !!settings?.businessPhone,
    date: settings?.voucherShowDate !== false,
    badge: settings?.voucherShowBadge !== false,
    logo: settings?.voucherShowLogo !== false,
  };

  return (
    <div className="min-h-screen bg-neutral-100 dark:bg-neutral-900">
      {/* Toolbar — hanya di layar, tidak ikut ke kertas */}
      <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b shadow-sm px-4 py-3 flex items-center gap-3 print:hidden">
        <a
          href="/admin/vouchers"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali
        </a>
        <div className="flex-1 text-center text-sm font-medium flex items-center justify-center gap-1.5">
          <Store className="w-4 h-4 text-orange-500" />
          Cetak Voucher — {codeParam ? `Kode ${codeParam}` : `Batch ${batchId}`} ({vouchers?.length ?? 0} lembar,{' '}
          {Math.max(1, Math.ceil((vouchers?.length ?? 0) / 30))} halaman) · saat dicetak, voucher otomatis ditandai penjualan fisik
        </div>
        <button
          onClick={async () => {
            setMarking(true);
            try {
              // Voucher yang dicetak dijual fisik: tandai agar tidak bisa dibeli online
              const res = await api.post(`/vouchers/batches/${batchId}/mark-offline`);
              const marked = res.data?.data?.marked ?? 0;
              if (marked > 0) {
                toast.info(`${marked} voucher ditandai penjualan fisik (tidak bisa dibeli online)`);
              }
              window.print();
            } catch {
              toast.error('Gagal menandai batch, voucher tetap bisa dibeli online');
            } finally {
              setMarking(false);
            }
          }}
          disabled={marking}
          className="inline-flex items-center gap-2 bg-blue-600 text-white text-sm font-medium px-4 py-2 rounded-lg hover:opacity-90 disabled:opacity-60"
        >
          {marking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />} Cetak
        </button>
      </div>

      {isLoading || (!batchId && !codeParam) ? (
        <div className="flex justify-center p-16 print:hidden">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="p-4 print:p-0">
          {/* Kertas A4 */}
          <style>{`
            @page { size: A4; margin: 6mm; }
            @media print {
              body { background: white !important; }
            }
            .a4-sheet {
              width: 210mm;
              min-height: 297mm;
              margin: 0 auto;
              background: white;
              color: black;
              box-shadow: 0 2px 12px rgba(0,0,0,0.15);
              padding: 4mm;
            }
            @media print {
              .a4-sheet { box-shadow: none; padding: 0; width: auto; min-height: auto; }
            }
            .voucher-grid {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 3mm;
            }
            /* Kartu voucher informatif — gradien gelap per profil (3×10 = 30 per A4) */
            .voucher-card {
              border-radius: 2.2mm;
              height: 25.1mm; /* 10 baris + 9 gap 3mm = pas 30 kartu per A4 */
              padding: 0;
              display: flex;
              flex-direction: column;
              overflow: hidden;
              break-inside: avoid;
              page-break-inside: avoid;
              color: #fff;
              background: linear-gradient(135deg, var(--g1) 0%, var(--g2) 100%);
              border-left: 1.2mm solid var(--accent);
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
              font-family: Arial, Helvetica, sans-serif;
              line-height: 1.2;
            }
            /* Background custom (di-upload admin): gambar + overlay gelap agar teks tetap terbaca */
            .voucher-card.bg-custom {
              background-image:
                linear-gradient(rgba(4, 14, 34, 0.78), rgba(4, 14, 34, 0.86)),
                var(--bg-img);
              background-size: cover;
              background-position: center;
            }
            .vc-head {
              display: flex;
              align-items: center;
              gap: 1.4mm;
              padding: 1.1mm 2.2mm 0.7mm 2.2mm;
            }
            .vc-wifi {
              height: 4.2mm; width: 4.2mm; border-radius: 50%;
              background: var(--accent);
              display: flex; align-items: center; justify-content: center;
              flex-shrink: 0;
            }
            .vc-wifi img { height: 2.7mm; width: 2.7mm; object-fit: contain; }
            .vc-brand { font-size: 7.5pt; font-weight: 800; letter-spacing: 0.2px; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; }
            .vc-badge {
              font-size: 4.6pt; font-weight: 800; letter-spacing: 1px;
              color: #fde047; border: 0.3mm solid rgba(253, 224, 71, 0.75);
              border-radius: 6mm; padding: 0.4mm 1.8mm; flex-shrink: 0;
            }
            .vc-mid {
              flex: 1;
              display: flex;
              align-items: stretch;
              gap: 1.8mm;
              padding: 0 2.2mm;
              min-height: 0;
              overflow: hidden;
            }
            .vc-info { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 0.5mm; min-width: 0; }
            .vc-row { display: flex; align-items: baseline; gap: 1.2mm; white-space: nowrap; }
            .vc-label { font-size: 4.4pt; font-weight: 700; letter-spacing: 0.8px; color: rgba(255,255,255,0.62); text-transform: uppercase; flex-shrink: 0; }
            .vc-price { font-size: 9pt; font-weight: 800; line-height: 1.05; }
            .vc-dur { font-size: 6.5pt; font-weight: 700; }
            .vc-dur small { font-weight: 500; color: rgba(255,255,255,0.75); font-size: 5pt; }
            .vc-codebox {
              flex: 1.05;
              background: rgba(255,255,255,0.94);
              border-radius: 1.6mm;
              display: flex; align-items: center; justify-content: center;
              padding: 1mm 1.4mm;
              min-width: 0;
            }
            .vc-code {
              font-family: 'Courier New', monospace;
              font-size: 10pt; font-weight: 800; letter-spacing: 0.8px;
              color: var(--g2);
              white-space: nowrap;
            }
            .vc-login {
              display: flex; align-items: center; gap: 1mm;
              padding: 0.7mm 2.2mm 0 2.2mm;
              font-size: 5.4pt; font-weight: 600;
            }
            .vc-login b { font-size: 6pt; font-weight: 800; }
            .vc-warn {
              margin: 0.7mm 2.2mm 0 2.2mm;
              background: rgba(253, 224, 71, 0.14);
              border-left: 0.6mm solid #facc15;
              border-radius: 0.8mm;
              padding: 0.5mm 1.2mm;
              font-size: 4.4pt;
              color: rgba(255,255,255,0.88);
              text-align: center;
              white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
            }
            .vc-foot {
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 0.8mm 2.2mm 1mm 2.2mm;
              font-size: 4.8pt;
              color: rgba(255,255,255,0.85);
            }
            .vc-foot .cs { font-weight: 700; color: #fff; white-space: nowrap; display: flex; align-items: center; gap: 0.7mm; }
            .vc-foot .date { display: flex; align-items: center; gap: 0.7mm; }
            .vc-foot svg, .vc-login svg { display: inline-block; vertical-align: middle; }
            /* Palet gelap — dipilih per PROFIL voucher (hash stabil) */
            .v-0 { --g1: #0e2f5e; --g2: #17518f; --accent: #3b82f6; } /* biru */
            .v-1 { --g1: #06392b; --g2: #0b6247; --accent: #10b981; } /* emerald */
            .v-2 { --g1: #2a1a5c; --g2: #45309b; --accent: #a78bfa; } /* ungu */
            .v-3 { --g1: #5c1230; --g2: #96214e; --accent: #fb7185; } /* rose */
            .v-4 { --g1: #5c3a08; --g2: #9a6410; --accent: #fbbf24; } /* amber */
            .v-5 { --g1: #083a45; --g2: #0f6272; --accent: #22d3ee; } /* cyan */
            .v-6 { --g1: #1b245c; --g2: #2d3da0; --accent: #818cf8; } /* indigo */
            .v-7 { --g1: #103b3f; --g2: #196369; --accent: #2dd4bf; } /* teal */
          `}</style>

          <div className="a4-sheet">
            <div className="voucher-grid">
              {vouchers?.map((v) => {
                const durExt = v.profile.timeLimit || v.profile.dataLimit;
                return (
                  <div
                    key={v.id}
                    className={`voucher-card v-${colorForProfile(v.profileId)}${settings?.voucherBgUrl ? ' bg-custom' : ''}`}
                    style={settings?.voucherBgUrl ? ({ ['--bg-img' as any]: `url('${settings.voucherBgUrl}')` } as React.CSSProperties) : undefined}
                  >
                    {/* Header: ikon WiFi / logo + nama bisnis + badge VOUCHER */}
                    <div className="vc-head">
                      {show.logo && (
                        <div className="vc-wifi">
                          {logo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={logo} alt="" />
                          ) : (
                            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" style={{ height: '3mm', width: '3mm' }}>
                              <path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0" strokeLinecap="round" />
                              <circle cx="12" cy="20" r="1.4" fill="#fff" />
                            </svg>
                          )}
                        </div>
                      )}
                      <span className="vc-brand">{appName}</span>
                      {show.badge && <span className="vc-badge">VOUCHER</span>}
                    </div>

                    {/* Tengah: harga & durasi (kiri) + kode (kanan) */}
                    <div className="vc-mid">
                      <div className="vc-info">
                        {show.price && (
                          <span className="vc-row">
                            <span className="vc-label">Harga</span>
                            <span className="vc-price">Rp {Number(v.profile.priceCustomer).toLocaleString('id-ID')}</span>
                          </span>
                        )}
                        {show.duration && (
                          <span className="vc-row">
                            <span className="vc-label">Durasi</span>
                            <span className="vc-dur">
                              {v.profile.validity}
                              {durExt ? <small> ({durExt})</small> : null}
                            </span>
                          </span>
                        )}
                      </div>
                      <div className="vc-codebox">
                        <span className="vc-code">{prettyCode(v.code)}</span>
                      </div>
                    </div>

                    {/* Alamat login */}
                    {show.login && (
                      <div className="vc-login">
                        <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" style={{ height: '2.4mm', width: '2.4mm', flexShrink: 0 }}>
                          <circle cx="12" cy="12" r="10" />
                          <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                        </svg>
                        <span>
                          Login: <b>{settings!.voucherLoginUrl}</b>
                        </span>
                      </div>
                    )}

                    {/* Peringatan */}
                    {show.warning && <div className="vc-warn">{settings!.voucherWarningText}</div>}

                    {/* Footer: CS + tanggal */}
                    {(show.cs || show.date) && (
                      <div className="vc-foot">
                        <span className="cs">
                          {show.cs && (
                            <>
                              <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" style={{ height: '2.2mm', width: '2.2mm', verticalAlign: '-0.3mm', marginRight: '0.7mm' }}>
                                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                              </svg>
                              CS: {settings!.businessPhone}
                            </>
                          )}
                        </span>
                        {show.date && <span className="date">{formatDate(v.createdAt)}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PrintVouchersPage() {
  return (
    <Suspense fallback={<div className="flex justify-center p-16"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>}>
      <VoucherPrintContent />
    </Suspense>
  );
}
