# Roadmap WiFi Manager

Status per 31 Oktober 2026. Semua fitur di bawah **selesai dan teruji**:

- ✅ Auth & role (JWT, refresh, avatar, ganti password)
- ✅ Voucher: profil, batch, cetak A4 berwarna, penjualan fisik (isOffline), sinkron USED, pembersihan router otomatis
- ✅ PPPoE: profil, langganan, auto-suspend, reminder, tagihan bulanan otomatis (bayar QRIS/tunai)
- ✅ Pembayaran: QRIS gateway, saldo reseller, konfirmasi tunai admin
- ✅ Portal publik (captive portal): cek voucher + beli tanpa akun + toggle admin
- ✅ Live chat (semua role) + collapse panel + Saran AI + **real-time WebSocket (instan, tanpa polling)** + **AI auto-reply saat admin offline + pilihan "Bicara dengan Admin / Lanjut dengan AI" saat admin online**
- ✅ AI: copilot admin read-only, ringkasan harian WA, saran balasan chat, deteksi penyalahgunaan, chatbot portal (provider-agnostic OpenAI/Anthropic)
- ✅ Leaderboard reseller + badge peringkat (komisi bulan ini/total)
- ✅ Info & pengumuman, Notifikasi (badge + push browser), Audit log
- ✅ Dashboard real data (admin/customer/reseller), Laporan + export CSV
- ✅ Branding dinamis (nama, logo, background voucher), dark mode, Poppins, responsif
- ✅ Infrastruktur: Redis portable, gateway PM2, migrasi tersusun

---

## AI — Fitur yang direncanakan

Berdasarkan fondasi AI yang sudah jadi (ai.service provider-agnostic + pola tools read-only + gateway WhatsApp wa-express):

| # | Fitur | Deskripsi | Usaha |
|---|---|---|---|
| A1 | ~~Draft Pengumuman & Broadcast WA~~ ✅ **SELESAI** | Endpoint `draft-announcement` & `broadcast-wa` + dialog "Buat dengan AI" di halaman Info. | - |
| A2 | ~~Insight Pelanggan per User~~ ✅ **SELESAI** | Tombol Analisis AI di halaman Users + endpoint `/admin/ai/user-insight`. | - |
| A3 | ~~Rekomendasi Harga Paket~~ ✅ **SELESAI** | Kartu Insight Penjualan di halaman Voucher + endpoint `/admin/ai/package-insights`. | - |
| A4 | ~~Troubleshooting Assistant di Portal~~ ✅ **SELESAI** | Endpoint `/portal/troubleshoot` + tombol "Lapor Kendala Internet" di tab Tanya AI: AI pandu diagnosis bertahap + auto-cek voucher. | - |
| A5 | ~~Sentimen Live Chat~~ ✅ **SELESAI** | Keyword-based frustrasi deteksi (gratis & instan) di listConversations + sendMessage; WA alert ke admin saat pelanggan frustratif; badge ⚠️ di daftar chat. | - |
| A6 | ~~Laporan PDF + narasi AI~~ ✅ **SELESAI** | Laporan Bulanan AI di halaman Laporan: narasi AI otomatis, breakdown per tipe, top reseller, tombol Cetak + cron tanggal 1 tiap bulan ke WA admin. | - |
| A7 | ~~**Prediksi Churn PPPoE (AI)**~~ ✅ **SELESAI** | Skor risiko 0-100 deterministik per langganan (tertunggak & usianya, riwayat telat bayar, suspensi, lama tak bayar, pelanggan baru) → RENDAH/SEDANG/TINGGI dengan alasan; narasi strategi retensi AI (fail-safe); tombol Tawaran WA per pelanggan; cron mingguan Senin 07:45 alert WA. Halaman `/admin/churn` + menu sidebar. | - |

---

## Non-AI — Belum ter-realisasikan

### Prioritas Tinggi

| # | Fitur | Deskripsi | Usaha |
|---|---|---|---|
| 1 | ~~**2FA admin**~~ ✅ **SELESAI** | OTP 6 digit via WhatsApp gateway wa-express setelah password benar: `POST /auth/login` → `requiresOtp` + pendingToken 5 menit → `POST /auth/verify-otp`. OTP di-hash SHA-256 di memori, 5 percobaan, maks 5 OTP/10 menit (fail-closed); gateway gagal kirim → fail-open + log. Toggle di Settings → Keamanan; butuh nomor HP di profil admin. Audit `auth.login` `twoFactor: true`. | - |
| 2 | ~~**Chat real-time WebSocket**~~ ✅ **SELESAI** | Socket.IO: pesan instan via event `chat:message` (auth JWT, room per percakapan), frontend update cache TanStack Query langsung tanpa refresh. **+ AI auto-reply saat admin offline** (mode percakapan ADMIN/AI, bubble "Asisten AI", fallback statis bila provider gagal, gate `aiEnabled`) dan **pilihan saat admin online**: Bicara dengan Admin / Lanjut dengan AI; admin membalas = takeover otomatis; tombol Ambil Alih. **+ indikator "sedang mengetik" dua arah** (`chat:typing`, identitas dari JWT, hanya diteruskan ke lawan bicara, auto-stop 6 detik) dan **status AI mengetik** (`chat:reply_status`, padam di blok `finally`), **+ status online partner** (titik hijau + label "Online"; event `chat:presence` saat konek/putus + field `partnerOnline` di daftar percakapan). | - |

### Prioritas Menengah

| # | Fitur | Deskripsi | Usaha |
|---|---|---|---|
| 3 | ~~**Export Excel (.xlsx)**~~ ✅ **SELESAI** | `format=xlsx` di endpoint laporan transaksi (exceljs): lembar "Transaksi" (judul+periode, header biru beku, angka format Rupiah, baris TOTAL, lebar kolom otomatis) + lembar "Ringkasan" per tipe & metode. Tombol Export Excel di halaman Laporan. | - |
| 4 | ~~**PWA (installable)**~~ ✅ **SELESAI** | Manifest dinamis (nama ikut bisnis), ikon 192/512/maskable, service worker (statis cache-first, navigasi network-first + halaman offline; API tak pernah dari cache), theme-color & registrasi otomatis di produksi. | - |
| 5 | ~~**Deteksi anomali lanjutan**~~ ✅ **SELESAI** | Di halaman Anomali: voucher terjual tak pernah dipakai (>7 hari), top-up mencurigakan 24 jam (bukti tunai ≥3x menggantung per user, volume >Rp300.000/≥5x), lonjakan login gagal (in-memory 30 menit, target & IP teratas; ≥10 = lonjakan). Analisis AI mencakup semua temuan. | - |

### Prioritas Rendah

| # | Fitur | Deskripsi | Usaha |
|---|---|---|---|
| 6 | **Multi-router / multi-NAS** | Beberapa MikroTik per cabang/area: voucher & PPPoE per router. | Besar |
| 7 | ~~**Query bahasa natural untuk laporan**~~ ✅ **SELESAI** | Kartu "Tanya Data" di halaman Laporan: pertanyaan bebas → AI ekstrak filter (periode/tipe/status, plus fallback kata kunci deterministik) → query database asli → jawaban AI + tabel hasil. | - |

### Fitur Ringan Pilihan (2026-11-01) — 7 quick wins

| # | Fitur | Deskripsi | Usaha |
|---|---|---|---|
| R1 | ~~**Backup database otomatis harian**~~ ✅ **SELESAI** | Cron 03:00 `backup.service.ts` (mysqldump dari DATABASE_URL) → `backups/auto-db-*.sql`, rotasi otomatis sisakan 7 terbaru; dipakai juga manual. | - |
| R2 | ~~**Alert stok voucher menipis**~~ ✅ **SELESAI** | Setting `lowStockThreshold` (0=mati); setiap voucher terjual (SALDO & QRIS) cek stok — di bawah ambang → WA admin sekali sampai restock (re-arm otomatis); banner kuning di dashboard admin. | - |
| R3 | ~~**Reminder WA massal tagihan tertunggak**~~ ✅ **SELESAI** | Tombol "Reminder WA Tertunggak" di daftar tagihan admin: dialog konfirmasi (penerima/tagihan/total) → WA personal per pelanggan berisi daftar tagihan lewat tempo, jeda 400ms, tercatat audit `wa.invoice_reminder`. | - |
| R4 | ~~**Halaman Status Publik `/status`**~~ ✅ **SELESAI** | Halaman tanpa login: hotspot/QRIS/database dengan indikator normal/gangguan, refresh tiap menit, versi aplikasi di footer. | - |
| R5 | ~~**Export pelanggan & langganan ke Excel**~~ ✅ **SELESAI** | `GET /admin/users/export` & `GET /pppoe/subscriptions/export` (exceljs, header biru beku, format Rupiah, baris TOTAL di langganan) + tombol Export Excel di halaman Users & PPPoE. | - |
| R6 | ~~**Cetak ulang voucher satuan**~~ ✅ **SELESAI** | `GET /vouchers/by-code/:code` + `/print/vouchers?batchId=..&code=..` merender 1 kartu; tombol printer per baris di dialog isi batch. | - |
| R7 | ~~**Riwayat koneksi untuk customer sendiri**~~ ✅ **SELESAI** | `GET /vouchers/my-usage` (sesi router difilter voucher milik user, fail-safe bila router offline) + kartu "Koneksi Aktif Sekarang" di halaman Voucher Saya (perangkat, uptime, sisa waktu; refresh 30 dtk). | - |

---

## Mobile Admin UI — Perbaikan lintas halaman (audit 2026-12-05)

**Status:** hasil audit source code, disertai perbaikan terukur pada 2026-12-05: topbar mobile halaman Pengumuman dan layout header bersama sudah ditata ulang; type-check, lint file terkait, production build, dan pengukuran browser lulus. Temuan lintas halaman lain di bawah tetap menjadi roadmap. Dashboard admin dipakai sebagai salah satu baseline, tetapi keseragaman semua route belum dinyatakan selesai.

### Temuan utama

- Shell bersama di `frontend/src/app/(dashboard)/layout.tsx:16-20` memasang `BottomNav` untuk seluruh route dashboard, bukan hanya dashboard. `BottomNav.tsx:21-28` juga sudah memiliki 5 item ADMIN (Home, Voucher, Tunai, Transaksi, Info). Jika menu benar-benar hilang di route selain dashboard, perlu reproduksi runtime terlebih dahulu; source tidak menunjukkan conditional per halaman yang menyembunyikannya.
- Sidebar desktop memang disembunyikan pada mobile (`Sidebar.tsx:103-106`), sedangkan `Header.tsx:27-57` belum menyediakan tombol hamburger/menu. Akibatnya sebagian besar route admin hanya bisa dijangkau dari sidebar desktop, bukan dari navigasi mobile.
- Bottom nav memakai `pb-safe` (`BottomNav.tsx:56`), tetapi utility safe-area belum didefinisikan di `globals.css`; ruang bawah perlu dibuat eksplisit menggunakan `env(safe-area-inset-bottom)`.
- Active state bottom nav hanya cocok bila `pathname === item.href` (`BottomNav.tsx:58-59`), sehingga route turunan seperti `/admin/vouchers/usage` tidak menandai Voucher sebagai aktif.
- Audit inventory menemukan 8 route admin tanpa jalur menu mobile yang ditemukan: `/admin/ai`, `/admin/reports`, `/admin/leaderboard`, `/admin/audit`, `/admin/anomalies`, `/admin/churn`, `/admin/profile`, dan `/admin/about`. Gejala nav hilang di halaman lain belum direproduksi; lakukan pemeriksaan DOM dan computed style ketika service lokal tersedia.
- Grid dua panel chat menulis `lg:grid-cols-[320px,1fr]` (`components/chat/ChatContent.tsx:346`); koma menghasilkan deklarasi `grid-template-columns: 320px,1fr` yang tidak valid pada CSS hasil build, sehingga layout desktop dua kolom perlu diperbaiki dan diuji ulang.
- Banyak halaman memakai padding desktop `p-6` dan header action berjajar. Contoh paling jelas: Voucher (`admin/vouchers/page.tsx:40-65`), Users (`admin/users/page.tsx:54-84`), Reports (`admin/reports/page.tsx:137-176`), Settings (`admin/settings/page.tsx:215-228`), serta tabel Cash/Batch/Users yang membutuhkan pola mobile yang konsisten.
- Komponen tabel sudah memiliki wrapper overflow horizontal, tetapi itu hanya mencegah tabel melebar; belum menyelesaikan toolbar, tombol aksi, kepadatan kolom, dialog panjang, atau keterbacaan data pada lebar 360–430px.

### Inventaris route yang wajib masuk uji mobile

19 route admin harus diuji, termasuk route turunan dan halaman yang dibuka dari header/komponen:

`/admin`, `/admin/chat`, `/admin/ai`, `/admin/vouchers`, `/admin/vouchers/usage`, `/admin/pppoe`, `/admin/transactions`, `/admin/cash`, `/admin/reports`, `/admin/leaderboard`, `/admin/users`, `/admin/audit`, `/admin/anomalies`, `/admin/churn`, `/admin/infos`, `/admin/settings`, `/admin/profile`, `/admin/about`, `/admin/notifications`.

### Roadmap implementasi

#### P0 — Navigasi dan fondasi layout (dikerjakan pertama)

1. **Reproduksi bug BottomNav** pada akun ADMIN di viewport 360×800 dan 390×844: cek keberadaan DOM, computed style `display/position/z-index/bottom`, tinggi viewport, serta apakah konten menutupinya. Uji semua 19 route, bukan hanya `/admin`.
2. **Buat mobile menu lengkap ADMIN** melalui tombol “Semua Menu” pada Header yang membuka drawer/dialog scrollable. Pertahankan 5 item utama di BottomNav, lalu sediakan akses ke AI, Chat, PPPoE, Laporan, Leaderboard, Users, Audit Log, Anomali, Churn, Settings, Profil, Tentang, Notifikasi, dan Voucher Digunakan tanpa harus membuka desktop sidebar. Gunakan satu konfigurasi navigasi bertipe dengan grup eksplisit untuk Sidebar dan menu mobile, bukan indeks/slice array yang saat ini sudah menggeser kategori. Item aktif, gate fitur Chat, badge, logout, focus management, Escape, serta auto-close setelah navigasi harus konsisten; state drawer terpisah dari state lebar Sidebar desktop.
3. **Benahi safe-area dan ruang konten:** definisikan utility/class untuk `padding-bottom: calc(4rem + env(safe-area-inset-bottom))`, sesuaikan tinggi nav dengan safe-area, dan pastikan halaman/dialog tidak tertutup nav. Terapkan `min-w-0` pada shell/content dan larang horizontal overflow di body hanya bila tidak memotong tabel yang memang boleh di-scroll.
4. **Satukan active-state route turunan:** gunakan pencocokan exact untuk Dashboard dan prefix untuk route anak; `/admin/vouchers/usage` harus tetap menandai Voucher.
5. **Definisikan kontrak layout bersama:** page container mobile `px-4 py-4`, desktop tetap `md:p-6`; Header title/description boleh menyusut, action boleh wrap/stack, dan semua halaman memiliki bottom content padding yang sama.

**Output P0:** semua 19 route dapat dijangkau di mobile, BottomNav terlihat dan tidak menutupi konten, tidak ada horizontal page overflow, dan Sidebar desktop tidak perlu dipaksa tampil di layar kecil.

#### P1 — Standardisasi halaman data, toolbar, dan kartu

1. **Toolbar/header:** ubah action berjajar menjadi `flex-wrap` atau stack pada mobile; tombol penting memakai label pendek/ikon dengan tooltip. Prioritas: Voucher, Users, Reports, Cash, PPPoE, Transactions, Infos.
2. **Tabel data:** pertahankan horizontal scroll lokal yang sudah tersedia untuk data tabular, betulkan sel deskripsi panjang secara selektif (misalnya `whitespace-normal` pada detail Audit), dan pastikan catatan pembayaran lengkap bisa dibaca dengan touch. Card/list mobile diprioritaskan pada Users dan Cash jika pengujian alur utama masih sulit; Batch Voucher, Transactions, PPPoE, Audit, Infos, dan Voucher Usage tidak wajib ditulis ulang bila scroll lokal dan aksi sudah nyaman.
3. **Kartu ringkasan:** gunakan grid 2 kolom di 360–430px, judul/angka boleh wrap, dan hindari `min-width` tetap. Prioritas: Reports, Leaderboard, Churn, Anomalies, Voucher Usage.
4. **Filter/pagination:** filter menjadi full-width atau dua baris; tombol refresh/export tidak boleh mendorong lebar halaman. Prioritas: Reports, Audit, Churn, Anomalies, Voucher Usage.
5. **Halaman Settings:** susun kartu profil/logo/background dan grup input menjadi satu kolom pada mobile; tombol upload/hapus wrap; textarea dan preview tidak boleh memaksa lebar layar.
6. **Dialog:** semua dialog admin yang panjang (generate batch, isi batch, create/edit user, saldo, password, cash action, PPPoE, info, broadcast AI, insight AI) harus memiliki `max-h-[calc(100dvh-2rem)]`, overflow internal, footer/action sticky atau wrap, dan input nyaman disentuh.

**Output P1:** halaman data dapat dipakai satu tangan pada 360px tanpa zoom, tombol tidak keluar layar, dan tabel/dialog tetap memiliki jalur aksi yang jelas.

#### P2 — Halaman interaktif dan polish visual

1. **Chat admin:** verifikasi layout daftar percakapan + utas pada mobile, tinggi area pesan mengikuti `dvh`, composer tetap terlihat di atas BottomNav, dan tombol panel tidak menciptakan kolom minimum yang meluber.
2. **AI Assistant:** area chat, quick prompts, dan composer harus scroll internal; prompt panjang wrap; input/composer tetap terlihat saat keyboard virtual terbuka.
3. **Reports/Anomalies/Churn/Leaderboard:** rapikan grafik, badge, filter, dan aksi WA/AI agar tidak bertabrakan pada layar sempit.
4. **Polish konsisten:** spacing, radius, typography, dark mode, focus state, touch target minimal 44px, loading/empty/error state, serta safe-area iOS/Android.

### Strategi verifikasi dan acceptance criteria

- **Viewport wajib:** 360×800, 390×844, 430×932, dan 768×1024; regresi desktop 1280×720 serta 1366×768.
- **Route sweep:** login sebagai ADMIN lalu buka 19 route pada setiap viewport; cek BottomNav, Header, active state, navigasi menu lengkap, scroll, dialog, dan tombol aksi.
- **Visual:** ambil screenshot per kelompok (dashboard baseline, data table, reports, settings, chat/AI, profile/about) dalam mode terang dan gelap.
- **Automated smoke check:** assert BottomNav visible pada semua route, `document.documentElement.scrollWidth <= innerWidth`, konten terakhir tidak tertutup nav, tidak ada tombol dengan bounding box keluar viewport, dan tidak ada error console baru.
- **Regression:** ulangi smoke check untuk CUSTOMER dan RESELLER; desktop Sidebar, BottomNav tersembunyi, dashboard, branding, chat badge, dan print voucher tidak boleh berubah.

### Urutan kerja yang disarankan

1. P0 navigasi + safe-area + route active-state.
2. P1 shared container/header/table/dialog, lalu halaman Voucher/Users/Cash/Reports/PPPoE.
3. P1 halaman Audit/Infos/Leaderboard/Churn/Anomalies/Settings/Voucher Usage.
4. P2 Chat + AI + profile/about/notifications dan polish dark mode.
5. Full route sweep, screenshot, type-check, build, lalu update README frontend dan bagian ini dengan hasil verifikasi nyata.

---

## Infrastruktur (bukan fitur, tapi perlu)

| Item | Keterangan |
|---|---|
| ~~**Redis auto-start**~~ ✅ | Termasuk dalam `start-services.bat` (cek port dulu, nyalakan bila mati). |
| ~~**Auto-start semua service**~~ ✅ | `start-services.bat` memeriksa MySQL/Redis/gateway/backend/frontend lalu menyalakan yang mati; didaftarkan via registry Run HKCU (`WiFiManagerServices`) sehingga jalan saat login. `pm2 save` menyimpan daftar proses untuk `pm2 resurrect`. |
| ~~**Update `.env.example`**~~ ✅ | `SHADOW_DATABASE_URL` + kunci `GOPAY_GATEWAY_*` ditambahkan. |
| ~~**Multer 2.x**~~ ✅ | Upgrade dari 1.x (EOL) selesai — `multer@2.5` + `@types/multer@2`. |

---

## Rekomendasi urutan berikutnya

1. **A7 — Prediksi Churn PPPoE (AI)**: satu-satunya fitur AI yang tersisa (besar — butuh akumulasi data).
2. **Multi-router / multi-NAS**: untuk ekspansi cabang (besar).
