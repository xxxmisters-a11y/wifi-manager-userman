import type { MetadataRoute } from 'next';

/** Manifest PWA — nama aplikasi mengikuti setting admin (fallback WiFi Manager) */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let appName = 'WiFi Manager';
  try {
    const base = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3050';
    const res = await fetch(`${base}/api/v1/settings/about`, { next: { revalidate: 3600 } });
    const json = await res.json();
    if (json?.data?.appName) appName = json.data.appName;
  } catch {
    // backend belum hidup saat build — pakai nama default
  }

  return {
    name: `${appName} — Manajemen WiFi`,
    short_name: appName,
    description: 'Sistem manajemen voucher hotspot & langganan PPPoE',
    start_url: '/',
    display: 'standalone',
    // Warna selaras logo G-Net: latar putih, tema navy
    background_color: '#f2f2f2',
    theme_color: '#020a65',
    lang: 'id',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
