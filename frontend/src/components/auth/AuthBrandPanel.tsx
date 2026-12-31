'use client';

import { Wifi, Ticket, Network, QrCode, ShieldCheck } from 'lucide-react';
import { useAppName } from '@/hooks/useAppName';
import { AppLogo } from '@/components/shared/AppLogo';

/** Panel brand di sisi kiri halaman login/register (desktop) */
export function AuthBrandPanel() {
  const appName = useAppName();

  const features = [
    {
      icon: Ticket,
      title: 'Voucher Hotspot Instan',
      desc: 'Beli voucher, kode langsung bisa dipakai.',
    },
    {
      icon: Network,
      title: 'Manajemen PPPoE',
      desc: 'Aktivasi, perpanjangan, dan pantau langganan.',
    },
    {
      icon: QrCode,
      title: 'Pembayaran QRIS',
      desc: 'Transaksi tanpa uang tunai, konfirmasi otomatis.',
    },
  ];

  // Tier `max-height:820px` mencegah panel memaksa scroll di laptop 768px:
  // tanpa itu konten ±665px + padding 128px melebihi viewport.
  return (
    <aside className="hidden lg:flex relative overflow-hidden flex-col justify-between p-12 xl:p-16 bg-gradient-to-br from-[#020a65] via-[#182a8f] to-[#3c2a94] text-white [@media(max-height:820px)]:p-10">
      {/* Dekorasi latar */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 -right-24 w-[30rem] h-[30rem] rounded-full bg-sky-400/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -left-24 w-[26rem] h-[26rem] rounded-full bg-violet-500/25 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.15]"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.9) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          maskImage: 'radial-gradient(circle at 38% 32%, black, transparent 70%)',
          WebkitMaskImage: 'radial-gradient(circle at 38% 32%, black, transparent 70%)',
        }}
      />

      {/* Lockup brand — logo navy diletakkan di atas ubin putih agar kontras
          terhadap latar gelap; tanpa ubin, logo menyatu dengan gradien dan
          terbaca jauh lebih kecil dari ukuran sebenarnya. */}
      <div className="relative z-10 flex items-center gap-4 xl:gap-5">
        <div className="relative shrink-0">
          <div aria-hidden className="absolute -inset-3 rounded-full bg-sky-300/25 blur-2xl" />
          <AppLogo
            className="relative w-[84px] h-[84px] xl:w-[92px] xl:h-[92px] [@media(max-height:820px)]:w-[64px] [@media(max-height:820px)]:h-[64px] rounded-[24px] [@media(max-height:820px)]:rounded-[18px] bg-white p-1 shadow-2xl shadow-blue-950/50"
            fallback={
              <div className="relative w-[84px] h-[84px] xl:w-[92px] xl:h-[92px] [@media(max-height:820px)]:w-[64px] [@media(max-height:820px)]:h-[64px] rounded-[24px] [@media(max-height:820px)]:rounded-[18px] bg-white/15 backdrop-blur flex items-center justify-center border border-white/25 shadow-2xl shadow-blue-950/50">
                <Wifi className="w-1/2 h-1/2 text-white" />
              </div>
            }
          />
        </div>
        <div className="min-w-0">
          <p className="text-[26px] xl:text-3xl font-bold tracking-tight leading-none truncate">
            {appName}
          </p>
          <p className="mt-2.5 text-[11px] font-medium uppercase tracking-[0.22em] text-white/55">
            Manajemen Voucher &amp; Langganan
          </p>
        </div>
      </div>

      <div className="relative z-10 space-y-9 [@media(max-height:820px)]:space-y-6 max-w-md">
        <div className="space-y-4 [@media(max-height:820px)]:space-y-3">
          <h1 className="text-4xl xl:text-5xl [@media(max-height:820px)]:text-[32px] font-bold leading-[1.12] tracking-tight">
            Internet cepat,
            <br />
            <span className="bg-gradient-to-r from-sky-200 via-white to-indigo-200 bg-clip-text text-transparent">
              kelola lebih mudah.
            </span>
          </h1>
          <p className="text-white/75 text-base xl:text-lg [@media(max-height:820px)]:text-[15px] leading-relaxed">
            Satu aplikasi untuk voucher hotspot, langganan PPPoE, dan pembayaran —
            kapan saja, dari perangkat apa pun.
          </p>
        </div>

        <div className="space-y-3 [@media(max-height:820px)]:space-y-2">
          {features.map((f) => (
            <div
              key={f.title}
              className="flex items-start gap-3.5 rounded-2xl border border-white/12 bg-white/[0.07] p-3.5 [@media(max-height:820px)]:p-2.5 backdrop-blur-sm transition-colors hover:bg-white/[0.11]"
            >
              <div className="w-10 h-10 [@media(max-height:820px)]:w-9 [@media(max-height:820px)]:h-9 rounded-xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
                <f.icon className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-[15px] leading-snug">{f.title}</p>
                <p className="text-[13px] text-white/65 mt-0.5 leading-snug">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="relative z-10">
        <div className="h-px w-full bg-gradient-to-r from-white/25 via-white/10 to-transparent" />
        <div className="mt-4 flex items-center gap-2 text-[13px] text-white/60">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Transaksi aman &amp; tercatat otomatis</span>
        </div>
      </div>
    </aside>
  );
}

/** Header brand untuk tampilan mobile login/register */
export function AuthMobileBrand() {
  const appName = useAppName();
  return (
    <div className="lg:hidden flex flex-col items-center gap-3">
      {/* Logo tampil langsung tanpa ubin: logo admin umumnya sudah punya latar sendiri,
          sehingga ubin putih tambahan hanya membuatnya terlihat kecil. */}
      <div className="relative flex items-center justify-center">
        <div aria-hidden className="absolute w-28 h-28 rounded-full bg-blue-500/12 blur-2xl" />
        <AppLogo
          className="relative w-[86px] h-[86px] sm:w-24 sm:h-24 drop-shadow-lg"
          fallback={
            <div className="relative w-[86px] h-[86px] sm:w-24 sm:h-24 rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/25">
              <Wifi className="w-1/2 h-1/2 text-white" />
            </div>
          }
        />
      </div>

      <div className="text-center space-y-1">
        <p className="text-2xl font-bold tracking-tight text-foreground leading-tight">{appName}</p>
        <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
          Manajemen Voucher &amp; Langganan
        </p>
      </div>
    </div>
  );
}