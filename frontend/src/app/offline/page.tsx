import Link from 'next/link';

/** Halaman offline — ditampilkan service worker saat navigasi tanpa koneksi */
export default function OfflinePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="w-16 h-16 rounded-2xl bg-blue-500/10 flex items-center justify-center">
        <svg viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2" className="w-8 h-8">
          <path d="M12 2v10M12 22a10 10 0 1 0-10-10" strokeLinecap="round" />
          <path d="M18.36 6.64a9 9 0 1 1-12.73 0" strokeLinecap="round" opacity="0.3" />
        </svg>
      </div>
      <h1 className="text-2xl font-bold text-foreground">Tidak ada koneksi</h1>
      <p className="text-sm text-muted-foreground max-w-sm">
        Halaman ini tidak tersedia secara offline. Sambungkan kembali internet Anda lalu coba lagi —
        data transaksi selalu diambil langsung dari server agar tetap akurat.
      </p>
      <Link
        href="/"
        className="mt-2 inline-flex items-center gap-2 bg-blue-600 text-white text-sm font-medium px-4 py-2 rounded-lg hover:opacity-90"
      >
        Coba lagi
      </Link>
    </div>
  );
}
