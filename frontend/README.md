# WiFi Manager — Frontend

Antarmuka web untuk sistem manajemen WiFi (voucher hotspot, PPPoE, top-up saldo) dengan tiga role: **Admin**, **Reseller**, dan **Customer**. Mendukung **mode terang & gelap** serta branding dinamis (nama bisnis & logo diatur dari halaman Settings admin).

## Teknologi

- **Next.js 15** (App Router, Turbopack) + React 19 + TypeScript
- **Tailwind CSS 4** + komponen **shadcn/ui**
- **TanStack Query** (data fetching & cache)
- **Zustand** (state auth & UI)
- **sonner** (toast), **next-themes** (dark mode), **qrcode.react** (QRIS)
- **socket.io-client** (chat real-time via WebSocket ke backend)

## Instalasi

```bash
npm install
npm run dev        # dev server di http://localhost:3051
npm run build      # build production
npm start          # jalankan hasil build
```

### Environment

Buat `.env.local` (opsional — hanya perlu jika backend bukan default):

```env
# Default: http://localhost:3050/api/v1
NEXT_PUBLIC_API_URL=http://127.0.0.1:3051/api/proxy
```

Dua gaya konfigurasi didukung:
- **Langsung** ke backend: `NEXT_PUBLIC_API_URL=http://localhost:3050/api/v1`
- **Proxy Next.js** (default proyek ini): `NEXT_PUBLIC_API_URL=/api/proxy` — permintaan diteruskan ke backend lewat rewrite di `next.config.ts` (menghindari masalah CORS).

Untuk gaya proxy, tujuan rewrite diatur lewat `BACKEND_INTERNAL_URL` (default `http://127.0.0.1:3050`; dibaca saat `next build`, jadi mengubahnya perlu build ulang). Di VPS nilainya diisi otomatis oleh `../deploy/install-vps.sh`.

Backend harus berjalan dulu (lihat `../backend/README.md`).

### Akun uji

| Username | Password | Role |
|---|---|---|
| `admin` | `Admin123!` | ADMIN |
| `customer` | `Customer123!` | CUSTOMER |
| `reseller` | `Reseller123!` | RESELLER (saldo Rp100.000) |

## Fitur per Role

### Admin (`/admin`)
- **Deteksi Penyalahgunaan** (`/admin/anomalies`) — voucher yang dipakai lebih dari 2 perangkat berbeda terdeteksi dari sesi router, lengkap daftar MAC & pembeli, analisis AI, dan alert WA harian (cron 06:30). **Anomali lanjutan**: voucher terjual tak pernah dipakai (>7 hari), pola top-up mencurigakan 24 jam (bukti tunai berulang / volume melonjak), dan lonjakan login gagal (30 menit, target & IP teratas).
- **Prediksi Churn** (`/admin/churn`) — skor risiko berhenti berlangganan 0-100 per langganan PPPoE (deterministik dari data: tagihan tertunggak, riwayat telat bayar, suspensi, pelanggan baru), dikelompokkan RENDAH/SEDANG/TINGGI dengan bar skor & alasan; total tagihan berisiko, strategi retensi AI, tombol **Tawaran WA** per pelanggan berisiko, dan alert WA mingguan (Senin 07:45).
- **Export Excel** — tombol di halaman Users (daftar pengguna) dan PPPoE (daftar langganan + total aktif): berkas .xlsx siap laporan.
- **Cetak ulang voucher satuan** — ikon printer di tiap baris dialog isi batch membuka halaman cetak berisi satu kartu voucher.
- **Koneksi Aktif Sekarang** (halaman Voucher Saya, customer/reseller) — perangkat yang sedang online memakai voucher Anda: kode, paket, MAC/IP, durasi online, sisa waktu; refresh tiap 30 detik.
- **Status Publik** (`/status`) — halaman tanpa login: status Hotspot, Pembayaran QRIS, dan Database dengan indikator normal/gangguan, refresh otomatis tiap menit. Bisa ditautkan dari portal untuk pelanggan.
- **Reminder WA massal** (daftar tagihan admin) — sekali kirim pengingat ke semua pelanggan dengan tagihan lewat tempo, dengan dialog konfirmasi penerima.
- **Alert stok menipis** — banner kuning di dashboard admin + WA ke admin saat stok voucher profil di bawah ambang (`lowStockThreshold` di Settings).
- **PWA** — aplikasi dapat di-install di HP/desktop seperti native: manifest dinamis (nama ikut bisnis), **ikon logo PT GNETWIFI** (192/512 + maskable, apple-touch 180, favicon 16/32/48/ico), service worker (statis cache-first, navigasi network-first dengan halaman offline), warna tema navy `#020a65` dengan latar splash `#f2f2f2`. Data transaksi tidak pernah disajikan dari cache agar tetap akurat.
- **Tanya Data** (halaman Laporan) — pertanyaan bahasa bebas ("transaksi tunai minggu lalu") dijawab AI dengan angka dari data asli + tabel hasil; AI hanya mengekstrak filter, query tetap deterministik ke database.
- **Saran AI di live chat** — tombol Saran AI di utas chat admin: AI mengusulkan 3 balasan kontekstual dari 10 pesan terakhir, klik chip untuk mengisi kotak ketik.
- **AI Assistant** (`/admin/ai`) — copilot yang menjawab pertanyaan data bisnis dengan bahasa Indonesia (statistik, stok, tagihan, audit) via tools read-only; provider (OpenAI/Anthropic), endpoint, dan model diatur dari Settings. Ringkasan harian otomatis ke WA admin (cron 07:00) + tombol manual.
- **Badge Peringkat** — dashboard reseller menampilkan trofi "Peringkat #N Komisi Bulan Ini" di kartu saldo, dan halaman profil (reseller/customer) menampilkan badge peringkat di samping nama (reseller: komisi, customer: total belanja).
- **Leaderboard Reseller** (`/admin/leaderboard`) — peringkat komisi (margin voucher terjual) per reseller: tab Komisi Bulan Ini / Total, ringkasan komisi & voucher terjual, ikon tropi untuk 3 besar.
- **Audit Log** (`/admin/audit`) — riwayat aktivitas: waktu, pelaku (username + role), aksi berlabel, detail perubahan (mis. `amount 1000 · balanceBefore 160500 · balanceAfter 161500`), dan IP; pencarian, filter per aksi, serta paginasi.
- **Laporan** — **Laporan Bulanan AI** (narasi AI otomatis + breakdown per tipe + top reseller + tombol Cetak), grafik pendapatan harian, ringkasan per metode, filter periode/tipe, tabel transaksi, **Export Excel (.xlsx)** (dua lembar: Transaksi berformat — header biru, angka Rupiah, baris TOTAL, header beku + Ringkasan per tipe/metode) dan **Export CSV**.
- **Dashboard** — pendapatan hari ini, statistik nyata (stok voucher, PPPoE aktif, konfirmasi tunai tertunda, total user), transaksi terbaru (auto-refresh).
- **Voucher** — **pencarian voucher** (ketik sebagian kode → hasil: kode, profil, status, pembeli, tanggal beli + tombol Lihat Batch), **halaman Voucher Digunakan** (`/admin/vouchers/usage` — sesi aktif hotspot yang cocok dengan kode voucher terdaftar: pembeli, perangkat, durasi online, sisa waktu; auto-refresh 15 detik), **manajer profil voucher** (tambah profil dengan pilihan profil MikroTik langsung dari router + fallback input manual saat router tak terjangkau, ubah harga customer/reseller, masa aktif & batas, aktif/nonaktif), generate batch (langsung dibuat di MikroTik User Manager), lihat isi batch (status: Tersedia/Terjual/**Digunakan**), tombol **Sinkron Status** (menandai voucher terjual **maupun voucher fisik** yang sudah dipakai login dari sesi router menjadi Digunakan — cocokkan kode tanpa memedulikan huruf besar/kecil; otomatis juga via cron 15 menit), hapus voucher, **cetak voucher** (`/print/vouchers?batchId=...` — mencetak otomatis menandai batch sebagai **penjualan fisik** sehingga tidak bisa dibeli online; generate batch juga punya opsi "Jual fisik"). **Kartu cetak informatif modern** — desain gelap bergradien dengan aksen kiri: ikon WiFi/logo + nama bisnis + label VOUCHER, harga & durasi (+ batas waktu/kuota), kotak kode besar monospace, alamat login hotspot, strip peringatan kuning, nomor CS & tanggal cetak; lembar A4 3 kolom × 10 baris = 30 voucher/halaman (versi kompak). **Warna kartu berbeda per profil voucher** (hash stabil: profil sama = warna sama, profil berbeda = palet gelap berbeda — 8 palet). **Semua komponen kartu bisa diatur admin** di Settings → "Komponen Kartu Cetak Voucher": alamat login hotspot, teks peringatan, serta toggle Harga / Durasi / Alamat Login / Teks Peringatan / Nomor CS / Tanggal / Label VOUCHER / Logo. Background kartu opsional bisa diganti gambar PNG/JPG custom (dengan overlay gelap agar teks tetap terbaca).
- **PPPoE** — **manajer paket PPPoE** (tambah dari profil router + fallback manual, ubah harga/rate limit/masa aktif, aktif/nonaktif), buat langganan (pelanggan dipilih lewat pencarian otomatis dari database, bukan input ID manual; dengan pilihan pembayaran QRIS/tunai), daftar langganan (**filter status**: Aktif/Ditangguhkan/Kadaluarsa/**Dihentikan**; menu aksi per baris: **Hentikan langganan** — dengan alasan, akun router dinonaktifkan + tagihan & pengingat WA berhenti, **Aktifkan ulang**, **Hapus permanen** — akun router + record dihapus; semuanya dengan dialog konfirmasi), trigger suspend/reminder. Di **Settings → PPPoE**: "Hentikan Otomatis jika Tak Dibayar (hari)" (`pppoeAutoTerminateDays`, bawaan 30, 0 = mati) dan "Maksimal Pengingat per Tagihan" (`invoiceMaxReminders`, bawaan 4, 0 = tanpa batas) — keduanya dijalankan cron backend harian.
- **Transaksi & Konfirmasi Tunai** — semua transaksi, verifikasi bukti setor (terima/tolak).
- **Users** — daftar dengan **foto profil** tiap user + tombol **Analisis AI** per user (insight perilaku dari data nyata), buat user, edit role/status, **atur saldo** (dengan catatan mutasi), **reset password**.
- **Info & Pengumuman** — tulis pengumuman dengan target pembaca (Semua/Customer/Reseller), aktif-nonaktif, hapus; tampil di dashboard customer & reseller.
- **Settings** — profil bisnis (**nama**, telepon, **upload/hapus logo**), konten halaman Tentang, aturan operasional (minimal top-up, umur QRIS, umur bukti tunai, hari reminder PPPoE, **aktif/nonaktif live chat**, **pembersihan voucher dari router + jumlah hari** — record DB tetap untuk laporan), test koneksi MikroTik.
- **Profil & Tentang** — kelola akun sendiri, **upload/hapus foto profil** (tampil juga di sidebar), **tombol Keluar khusus mode mobile** (kartu merah di bawah halaman Profil — sidebar yang memuat tombol Keluar tersembunyi di layar kecil). Halaman **Tentang** menampilkan **Status Aplikasi**: versi, runtime Node, lama server berjalan, status layanan (Database/MikroTik/GoPay dengan indikator titik hijau/merah/kuning) dan badge fitur aktif (Live Chat, Portal Publik, AI, WhatsApp).

### Reseller (`/reseller`)
- Dashboard saldo + **5 kartu statistik sejajar** (Pendapatan Bulan Ini — margin dari voucher terjual, Total Top Up Saldo, Total Belanja Voucher, Total Voucher Dibeli, Total Voucher Terjual), Akses Cepat di bawah statistik, **beli voucher harga reseller** (bayar QRIS atau saldo), **top-up saldo** (QRIS/tunai), riwayat transaksi + detail (QR code, countdown, voucher), profil, tentang.

### Customer (`/customer`)
- Dashboard sambutan + info/pengumuman, **beli voucher hotspot**, langganan & perpanjangan PPPoE, riwayat transaksi, profil, tentang.

### Umum
- **Live Chat** (`/admin|reseller|customer/chat`) — customer/reseller ↔ admin dan customer ↔ reseller; daftar percakapan dengan **foto profil lawan bicara** (fallback inisial) & preview + badge belum dibaca, bubble chat dua arah, mulai chat baru lewat pencarian partner, **real-time via WebSocket (Socket.IO)** — pesan baru tampil seketika tanpa refresh (fallback polling daftar 30 detik), badge jumlah pesan belum dibaca di menu sidebar. **AI auto-reply saat admin offline**: pesan customer/reseller ke admin langsung dibalas "Asisten AI" (bubble ungu berlabel 🤖, jawaban dari katalog paket, bisa cek status voucher via kode); begitu admin online muncul banner pilihan **"Bicara dengan Admin"** (admin ambil alih) atau **"Lanjut dengan AI"**; admin melihat badge 🤖 AI di percakapan yang ditangani AI + tombol **Ambil Alih** (membalas juga otomatis ambil alih). **Indikator "sedang mengetik"**: lawan bicara melihat bubble tiga titik animasi saat Anda mengetik (event `chat:typing` diteruskan server hanya ke lawan bicara, identitas diambil dari JWT socket, padam otomatis bila diam 4,5 detik atau socket putus), dan saat AI akan membalas muncul bubble ungu "Asisten AI sedang mengetik" (`chat:reply_status`) yang selalu padam setelah balasan terkirim, fallback, error, maupun admin mengambil alih. **Status online**: titik hijau di avatar daftar percakapan & header utas + label "· Online" — awalnya dari field `partnerOnline` daftar percakapan (refresh 30 dtk), lalu diperbarui real-time via event `chat:presence` saat partner konek/putus.
- **Login/Register modern** — split-screen dengan panel brand di desktop: logo bisnis **84–92px di atas ubin putih** (logo admin umumnya navy di latar transparan; tanpa ubin ia menyatu dengan gradien navy panel sehingga terbaca jauh lebih kecil dari ukuran aslinya), nama bisnis + subjudul huruf renggang, headline bergradien, dan **3 keunggulan berbentuk kartu kaca** (ikon, judul, keterangan) plus baris "transaksi aman". Gradien panel disamakan dengan warna logo (`#020a65 → #182a8f → #3c2a94`). Ada **tier kompak otomatis di layar pendek** (`max-height:820px`: padding 40px, logo 64px, headline 32px) agar halaman tidak ikut scroll di laptop 1366×768 atau 1280×720. Input ber-ikon, toggle lihat password. **Versi mobile memakai header brand terpisah**: logo bisnis 86–96px tampil langsung tanpa ubin tambahan (logo admin biasanya sudah punya latar sendiri), nama bisnis 24px, subjudul huruf renggang, plus dekorasi blob halus di latar — proporsinya diseimbangkan agar tidak tenggelam di atas kartu form. **2FA admin** (opsional, diaktifkan dari Settings → Keamanan): setelah password benar, admin memasukkan kode 6 digit yang dikirim ke WhatsApp nomor HP admin (layar verifikasi dengan nomor tersamar); bila gateway wa-express bermasalah, login tetap bisa dilanjutkan tanpa OTP (fail-open, tercatat di log).
- **Skeleton loading** — placeholder dengan bentuk sesuai konten (kartu ringkasan, tabel, daftar, detail) untuk memuat awal dashboard admin, users, laporan, pengaturan, transaksi, PPPoE, tagihan, notifikasi, chat, dan halaman data lain; skeleton hanya tampil saat data awal belum ada, sedangkan refresh/mutasi/submit tetap memakai spinner ringkas. Dibangun dari komponen bersama `Skeleton`, `TableSkeleton`, `CardListSkeleton`, dan `ContentSkeleton`, mendukung mode terang/gelap dan responsif.

- **Branding dinamis** — nama bisnis & logo dari Settings admin tampil di sidebar, login, register, dan halaman Tentang (termasuk judul tab browser).
- **Bottom nav mobile** — 5 menu per role, dengan efek blur; di layar mobile, judul/header dan action halaman tersusun adaptif agar tidak terpotong (aksi berada di baris sendiri, judul/deskripsi bisa wrap); pada desktop topbar tetap satu baris. Statistik dashboard tampil 4 sejajar di layar kecil dan Akses Cepat mengalir 4 per baris.
- Notifikasi dengan **badge jumlah belum dibaca nyata di lonceng** + **browser push notification** (muncul di desktop saat ada notifikasi baru; izin diminta saat klik lonceng) + toast untuk semua aksi + proteksi route per role.
- Dashboard customer & reseller memakai **data nyata** (voucher terbeli, PPPoE aktif, total belanja/top-up).
- **Halaman Voucher Saya** (`/customer|reseller/my-vouchers`) — daftar semua voucher milik sendiri: kode (bisa disalin), paket, harga beli, tanggal beli & terakhir dipakai, status Siap Dipakai/Sudah Dipakai, pencarian + filter status, kartu ringkasan.

## Struktur Penting

```
src/
├── app/
│   ├── (auth)/            # login & register (layout split-screen)
│   └── (dashboard)/       # admin/ reseller/ customer/ + layout bersama
├── components/
│   ├── admin/             # Komponen khusus admin (dialog, daftar)
│   ├── auth/              # Input ber-ikon, panel brand
│   ├── chat/              # ChatContent (list + utas) & NewChatDialog
│   ├── layout/            # Sidebar, Header, BottomNav
│   ├── shared/            # AppLogo, InfoList, ProfileContent, AboutContent, QuickActions
│   └── ui/                # Komponen shadcn/ui
├── hooks/                 # useAppName/useAppLogo, useProtectedRoute, dll
├── lib/                   # api client (axios + auto-refresh token)
└── store/                 # Zustand (auth, ui)
```

## Konvensi

- **Autentikasi**: access token disimpan in-memory (bukan localStorage) dan auto-refresh lewat cookie httpOnly saat 401.
- **Warna**: gunakan token tema (`bg-card`, `text-muted-foreground`, `border`, dst.) agar komponen otomatis menyesuaikan mode terang/gelap. Hindari warna hardcoded tanpa varian `dark:`.
- **Branding**: jangan hardcode nama/ikon bisnis — gunakan `useAppName()` / `useAppLogo()` / `<AppLogo />`.
- Setiap fitur baru → update README ini (backend: `../backend/README.md`).
