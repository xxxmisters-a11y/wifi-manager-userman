# WiFi Manager — Backend

Backend API untuk sistem manajemen WiFi: **voucher hotspot**, **langganan PPPoE**, **top-up saldo reseller**, dan **pembayaran QRIS/tunai**, terintegrasi dengan **MikroTik User Manager** dan **GoPay Gateway**.

## Teknologi

| Lapisan | Teknologi |
|---|---|
| Runtime | Node.js 18+ (TypeScript, strict) |
| Framework | Express 4 |
| Real-time | Socket.IO (chat instan, auth JWT di handshake) |
| Database | MySQL / MariaDB + Prisma ORM |
| Antrian & worker | Redis + BullMQ (pengecekan pembayaran QRIS) |
| Cron | node-cron (auto-suspend, reminder, rekonsiliasi, auto-expire) |
| Router | node-routeros (MikroTik RouterOS API) |
| Auth | JWT (access + refresh), argon2, cookie httpOnly |
| Validasi | Zod |
| Log | Pino + pino-http |
| Excel | ExcelJS (export laporan .xlsx) |

## Struktur

```
src/
├── app.ts                  # Express app (helmet, CORS, static logo, rate limit)
├── server.ts               # Entry point + graceful shutdown + cron + worker
├── config/                 # env (zod), database (Prisma), redis
├── controllers/            # Handler per domain
├── services/               # Logika bisnis (transaksi, voucher, pppoe, settings, dll)
├── jobs/                   # Worker BullMQ + cron + settlement bersama
├── middlewares/            # auth, rbac, error, rate limit, upload, validate
├── routes/v1/              # Definisi route per domain
└── utils/                  # jwt, password, logger, kode unik, dll
prisma/
├── schema.prisma           # Skema database
├── migrations/             # Migrasi SQL
├── seed.ts                 # Akun admin pertama
└── seed-test-users.ts      # Akun uji customer & reseller
uploads/
├── logo/                   # Logo bisnis (dilayani statis)
└── pembayaran/             # Bukti setor tunai (TIDAK dilayani statis)
```

## Instalasi

1. **Prasyarat**: Node.js 18+, MySQL/MariaDB, Redis, (opsional) MikroTik CHR & GoPay Gateway.
2. **Install dependensi**:
   ```bash
   npm install
   ```
3. **Salin env & sesuaikan**:
   ```bash
   cp .env.example .env
   ```
   Minimal yang wajib diisi: `DATABASE_URL`, `SHADOW_DATABASE_URL`, `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (min. 32 karakter), `FRONTEND_URL`, `MIKROTIK_*`, `GOPAY_GATEWAY_*`.

   Contoh membuat database + user di MySQL/MariaDB:
   ```sql
   CREATE DATABASE wifi_express CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE DATABASE wifi_express_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'wifi_express'@'localhost' IDENTIFIED BY '';
   GRANT ALL PRIVILEGES ON wifi_express.* TO 'wifi_express'@'localhost';
   GRANT ALL PRIVILEGES ON wifi_express_shadow.* TO 'wifi_express'@'localhost';
   ```
4. **Migrasi & generate client**:
   ```bash
   npx prisma migrate deploy   # terapkan migrasi
   npx prisma generate         # generate Prisma Client
   ```
5. **Seed akun admin** (idempoten):
   ```bash
   npm run seed
   # Admin dibuat: admin / Admin12345!
   ```
   Akun uji (opsional):
   ```bash
   npx ts-node prisma/seed-test-users.ts
   # customer / Customer123!  dan  reseller / Reseller123! (saldo Rp100.000)
   ```
6. **Jalankan**:
   ```bash
   npm run dev        # development (nodemon)
   npm run build && npm start   # production
   ```
7. Cek kesehatan: `curl http://localhost:3050/health`

## Variabel Environment

Lihat `.env.example`. Yang penting:

| Variabel | Keterangan |
|---|---|
| `PORT` | Port API (default 3000; dev proyek ini 3050) |
| `FRONTEND_URL` | Origin frontend yang diizinkan CORS (varian localhost/127.0.0.1 dengan port sama otomatis diizinkan) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Secret token (min. 32 char) |
| `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | Umur token (default 15m / 7d) |
| `COOKIE_DOMAIN` / `COOKIE_SECURE` | Cookie refresh token; kosong/`localhost` = host-only, `COOKIE_SECURE=true` untuk HTTPS |
| `MIKROTIK_*` | Host/port/user/password/TLS RouterOS API |
| `GOPAY_GATEWAY_URL` / `GOPAY_GATEWAY_API_KEY` | Gateway QRIS |
| `UPLOAD_DIR` / `MAX_UPLOAD_SIZE_MB` | Lokasi & batas upload (default ./uploads, 5MB) |

## Role

- **ADMIN** — akses penuh: kelola user, voucher, PPPoE, transaksi, info, pengaturan.
- **RESELLER** — beli voucher harga reseller, top-up saldo (QRIS/tunai), bayar dengan saldo.
- **CUSTOMER** — beli voucher harga normal, langganan & perpanjang PPPoE.

## Daftar Endpoint

Semua path di bawah prefix **`/api/v1`**. Header `Authorization: Bearer <accessToken>` wajib untuk endpoint ber-(auth). Access token didapat dari login/refresh.

### Auth — `/auth`
| Method | Path | Akses | Keterangan |
|---|---|---|---|
| POST | `/register` | publik | Daftar akun customer |
| POST | `/login` | publik | Login (identifier = username/email). **2FA admin aktif** → respons `{requiresOtp: true, pendingToken, phoneMasked}` tanpa sesi; OTP 6 digit dikirim via WhatsApp ke HP admin |
| POST | `/verify-otp` | publik (pendingToken) | Verifikasi OTP 2FA admin → sesi penuh (5 percobaan, OTP berlaku 5 menit, maks 5 OTP/10 menit) |
| POST | `/refresh` | cookie/body | Rotasi refresh token |
| POST | `/logout` | (auth) | Cabut refresh token |
| GET | `/me` | (auth) | Profil sendiri |
| PATCH | `/me` | (auth) | Update nama/HP sendiri |
| POST | `/avatar` | (auth) | Upload foto profil sendiri (multipart `file`, PNG/JPG/WebP maks 2MB) |
| DELETE | `/avatar` | (auth) | Hapus foto profil |
| POST | `/change-password` | (auth) | Ganti password (sesi lain dicabut) |

### Publik — `/settings`
| Method | Path | Keterangan |
|---|---|---|
| GET | `/settings/about` | Nama bisnis, telepon, logo, konten Tentang (tanpa login) |
| GET | `/settings/app-status` | Status layanan publik (versi, database/MikroTik/GoPay) — dipakai halaman `/status` |
| GET | `/settings/app-status` | Status aplikasi untuk halaman Tentang: versi, runtime Node, uptime, status layanan (database/MikroTik/GoPay — semua fail-safe) & fitur aktif (tanpa login) |

### Info & Pengumuman
| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/infos` | (auth) | Info aktif sesuai role |
| GET | `/admin/infos` | ADMIN | Semua info |
| POST | `/admin/infos` | ADMIN | Buat info |
| PATCH | `/admin/infos/:id` | ADMIN | Edit / aktif-nonaktif |
| DELETE | `/admin/infos/:id` | ADMIN | Hapus |

### Pengaturan Aplikasi — `/admin/settings` (ADMIN)
| Method | Path | Keterangan |
|---|---|---|
| GET | `/` | Semua setting |
| PUT | `/` | Update setting (lihat kunci di bawah) |
| POST | `/logo` | Upload logo (multipart field `file`, maks 2MB, PNG/JPG/WebP/SVG) |
| DELETE | `/logo` | Hapus logo (kembali ke default) |
| POST | `/voucher-bg` | Upload background kartu voucher (PNG/JPG/WebP maks 2MB) |
| DELETE | `/voucher-bg` | Hapus background voucher (kembali ke warna pastel) |

Kunci setting: `voucherCleanupEnabled` (aktif/nonaktif pembersihan), `voucherCleanupDays` (hapus voucher terpakai dari router setelah N hari sejak dipakai; record DB tetap untuk laporan), `appName`, `businessPhone`, `logoUrl`, `voucherBgUrl`, `aboutContent`, `minTopupAmount`, `qrisActiveMinutes`, `cashExpiresDays`, `pppoeReminderDays`, `chatEnabled` (matikan untuk menonaktifkan fitur live chat — semua endpoint `/chat` menolak dengan 403 dan menu chat di frontend disembunyikan). Kartu cetak voucher: `voucherLoginUrl` (alamat login hotspot pada kartu), `voucherWarningText` (teks peringatan), dan toggle `voucherShowPrice/Duration/Login/Warning/Cs/Date/Badge/Logo` untuk menampilkan/menyembunyikan komponen kartu saat cetak.

### Statistik — `/stats` & `/admin/stats`
| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/stats/me` | (auth) | Statistik milik sendiri (voucher terbeli, PPPoE aktif, total belanja/top-up) untuk dashboard customer/reseller |

(ADMIN)
| Method | Path | Keterangan |
|---|---|---|
| GET | `/dashboard` | Stok voucher, PPPoE aktif, konfirmasi tunai tertunda, total user, pendapatan hari ini, transaksi terbaru |

### Users — `/admin/users` (ADMIN)
| Method | Path | Keterangan |
|---|---|---|
| GET | `/` | Daftar user (termasuk foto profil) |
| POST | `/` | Buat user (role bebas, saldo awal opsi untuk reseller) |
| PATCH | `/:id` | Ubah role/status/data |
| POST | `/:id/reset-password` | Reset password (semua sesi user dicabut) |
| POST | `/:id/adjust-balance` | Tambah/kurang saldo (tercatat di BalanceMutation) |

### Transaksi — `/transactions` (auth)
| Method | Path | Keterangan |
|---|---|---|
| POST | `/voucher` | Beli voucher (QRIS/SALDO) |
| POST | `/topup` | Top-up saldo reseller (QRIS/CASH) |
| POST | `/pppoe-renewal` | Perpanjang PPPoE (QRIS/CASH) |
| POST | `/:id/proof` | Upload bukti setor tunai (multipart `file`) |
| GET | `/:id/proof` | Ambil bukti (base64) |
| GET | `/` | Riwayat transaksi sendiri (paginasi) |
| GET | `/:id` | Detail transaksi |

### Transaksi Admin — `/admin/transactions` (ADMIN)
| Method | Path | Keterangan |
|---|---|---|
| GET | `/` | Semua transaksi (paginasi) |
| GET | `/pending-cash` | Transaksi tunai menunggu konfirmasi |
| POST | `/:id/confirm-cash` | Konfirmasi tunai (saldo masuk/PPPoE aktif) |
| POST | `/:id/reject-cash` | Tolak tunai (wajib alasan) |

### Voucher — `/vouchers`
| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/catalog` | (auth) | Katalog + stok (harga sesuai role) |
| GET | `/my` | (auth) | Voucher milik sendiri + detail pembelian (paket, harga, tanggal beli & terakhir dipakai) |
| POST/PUT | `/profiles[/:id]` | ADMIN | Kelola profil voucher |
| POST | `/batches` | ADMIN | Generate batch voucher (1–1000, dibuat di MikroTik UM; `isOffline: true` = untuk dijual fisik, tidak bisa dibeli online) |
| POST | `/batches/:batchId/mark-offline` | ADMIN | Tandai semua voucher AVAILABLE dalam batch sebagai penjualan fisik (dipanggil otomatis saat mencetak) |
| GET | `/active-usage` | ADMIN | Voucher yang sedang online (sesi aktif router yang cocok dengan kode voucher terdaftar) |
| POST | `/sync-usage` | ADMIN | Sinkron manual: tandai voucher SOLD **dan voucher fisik (`AVAILABLE` + `isOffline`)** yang pernah dipakai login hotspot menjadi USED (cron tiap 15 menit juga menjalankannya). Pencocokan kode dengan username sesi router case-insensitive. Mengembalikan `{ sessionsChecked, soldChecked, physicalChecked, markedUsed }` |
| GET | `/batches`, `/batches/:batchId/vouchers` | ADMIN | Daftar batch & isi |
| GET | `/by-code/:code` | ADMIN | Satu voucher berdasarkan kode (cetak ulang satuan) |
| GET | `/my-usage` | (auth) | Sesi hotspot aktif milik user sendiri (perangkat, uptime, sisa waktu) |
| GET | `/search?q=` | ADMIN | Cari voucher lintas batch (cocokkan sebagian kode, maks 20 hasil; dipakai kotak pencarian di halaman Kelola Voucher) |
| DELETE | `/vouchers/:id` | ADMIN | Hapus voucher (kalau belum terjual) |

### PPPoE — `/pppoe`
| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET/POST | `/profiles` | ADMIN | Kelola profil PPPoE |
| POST | `/subscriptions` | ADMIN | Buat langganan + transaksi pembayaran |
| GET | `/subscriptions/all` | ADMIN | Semua langganan |
| GET | `/subscriptions` | (auth) | Langganan sendiri |
| GET | `/subscriptions/:id` | pemilik/ADMIN | Detail |
| POST | `/subscriptions/:id/terminate` | ADMIN | **Hentikan langganan** (body `{ reason }`): akun di router dinonaktifkan, semua tagihan & transaksi PENDING dibatalkan → reminder WA berhenti; status `TERMINATED`, record tetap ada |
| POST | `/subscriptions/:id/reactivate` | ADMIN | Aktifkan ulang langganan yang ditangguhkan/dihentikan (akun router diaktifkan, masa aktif baru satu periode dari sekarang) |
| DELETE | `/subscriptions/:id` | ADMIN | **Hapus permanen**: user dihapus dari router + record DB (riwayat transaksi tetap disimpan) |
| POST | `/cron/suspend`, `/cron/reminder` | ADMIN | Trigger manual auto-suspend/reminder |
| POST | `/cron/auto-terminate` | ADMIN | Jalankan auto-terminate sekarang (lihat pengaturan `pppoeAutoTerminateDays`) |

### MikroTik — `/admin/mikrotik` (ADMIN)
`GET /ping`, `GET/POST /profiles`, `POST /users`, `POST /users/:username/disable|enable`, `DELETE /users/:username`, `GET /sessions`.

### Notifikasi — `/notifications` (auth)
`GET /`, `GET /unread-count` (badge), `PATCH /:id/read`, `PATCH /read-all`.

### Live Chat — `/chat` (auth)
Percakapan 2 arah. Aturan pasangan: customer↔admin, reseller↔admin, customer↔reseller (reseller↔reseller tidak didukung; admin boleh dengan siapa pun). Seluruh endpoint menolak (403) jika admin mematikan `chatEnabled` di Pengaturan.

**Real-time WebSocket (Socket.IO):** server menjalankan Socket.IO di port yang sama dengan REST (`NEXT_PUBLIC_BACKEND_URL`/3050). Klien mengirim JWT di handshake (`auth.token`); koneksi ditolak bila token tidak valid. Setiap pesan baru di-emit ke kedua peserta percakapan sebagai event `chat:message` (payload: `conversationId`, `message{id, senderId, body, isFromAi, createdAt}`) — frontend meng-update tampilan seketika tanpa refresh/polling. Bila socket terputus, daftar percakapan tetap menyegarkan diri tiap 30 detik sebagai cadangan. **Indikator "sedang mengetik":** klien mengirim `chat:typing` dengan `{conversationId, isTyping}`. Server memverifikasi pengirim adalah peserta percakapan (identitas dari JWT, bukan payload) dan meneruskan status hanya ke lawan bicara sebagai event `chat:typing` dengan `{conversationId, userId, isTyping}`; status otomatis padam setelah 6 detik (jaring pengaman tab/socket terputus). **Siklus balasan AI:** selama AI akan membalas, server emit `chat:reply_status` dengan `{conversationId, responder:'AI', isTyping:true}` ke kedua peserta; status padam setelah balasan terkirim, fallback, error, atau admin mengambil alih. Indikator ini bukan pesan yang disimpan ke database. **Status online:** saat user konek/putus (socket terakhir), server menyiarkan `chat:presence` dengan `{userId, online}` ke semua partner percakapannya, dan `GET /chat/conversations` menyertakan field `partnerOnline` untuk seed awal (di-refresh polling 30 detik).

**AI auto-reply saat admin offline:** percakapan punya `mode` (`ADMIN` default, atau `AI`). Jika pengirim bukan admin dan **tidak ada admin online** (terdeteksi dari koneksi Socket.IO), AI langsung membalas otomatis (pesan bertanda `isFromAi` — tampil sebagai "Asisten AI") dan mode berubah `AI`; bila AI provider gagal, dikirim pesan fallback statis. Saat admin kembali online, pelanggan menerima event `chat:admin_online` dan bisa memilih: **Bicara dengan Admin** (mode → `ADMIN`, AI berhenti membalas) atau **Lanjut dengan AI** (AI tetap membalas meski admin online). Admin membalas saat mode `AI` = takeover otomatis (mode kembali `ADMIN`). Mode bisa diubah kapan pun lewat endpoint di bawah; hanya percakapan yang melibatkan ADMIN yang mendapat auto-reply (customer↔reseller tidak). Semuanya ter-gate `aiEnabled` di Pengaturan.

| Method | Path | Keterangan |
|---|---|---|
| GET | `/chat/partners` | Daftar user yang bisa diajak chat (termasuk foto profil) |
| POST | `/chat/conversations` | Mulai/ambil percakapan (body: `partnerId`) |
| GET | `/chat/conversations` | Daftar percakapan saya (preview + jumlah belum dibaca + `mode` + `adminOnline`) |
| GET | `/chat/conversations/:id/messages` | Isi pesan; pesan masuk otomatis ditandai dibaca |
| POST | `/chat/conversations/:id/messages` | Kirim pesan (body: `body`, maks 2000 char) + emit WebSocket ke peserta (+ AI auto-reply bila admin offline) |
| POST | `/chat/conversations/:id/mode` | Ubah mode percakapan (body: `mode`: `ADMIN`\|`AI`) |
| GET | `/chat/unread-count` | Total pesan belum dibaca (badge) |

### Laporan — `/admin/reports` (ADMIN)
| Method | Path | Keterangan |
|---|---|---|
| GET | `/revenue?days=30` | Deret pendapatan per hari (untuk grafik) |
| GET | `/transactions?type=&from=&to=&format=json\|csv\|xlsx` | Daftar + ringkasan transaksi. `format=csv`: CSV (BOM UTF-8). `format=xlsx`: Excel berformat (lembar "Transaksi" — header biru, lebar kolom otomatis, angka format Rupiah, baris TOTAL, header beku; lembar "Ringkasan" per tipe & metode pembayaran) |

### Tagihan PPPoE — `/invoices` (auth)
Tagihan bulanan otomatis untuk langganan PPPoE (dibuat cron harian mendekati jatuh tempo, horizon diatur `invoiceGenerateDays`).

**Pengingat tagihan tidak tanpa batas.** Cron harian 08:00 (`invoiceService.remindUnpaid`) hanya mengingatkan tagihan `PENDING` yang: (a) langganannya **bukan** `TERMINATED`, dan (b) belum mencapai `invoiceMaxReminders` (bawaan 4; 0 = tanpa batas). Setiap pengingat yang benar-benar terkirim menaikkan `PppoeInvoice.remindCount`. Pengingat massal manual ("Reminder WA Tertunggak") juga melewati langganan `TERMINATED`.

**Langganan berhenti otomatis** — cron harian 05:20 (`pppoeService.autoTerminateOverdue`): langganan yang lewat jatuh tempo lebih dari `pppoeAutoTerminateDays` hari (bawaan 30; 0 = mati) dihentikan seperti halnya dihentikan admin, dengan alasan "Tidak dibayar lebih dari N hari setelah jatuh tempo". Pembayaran perpanjangan/pelunasan setelahnya otomatis mengaktifkan kembali langganan.

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/invoices` | (auth) | Tagihan milik sendiri |
| POST | `/invoices/:id/pay-qris` | (auth) | Bayar via QRIS (transaksi INVOICE + worker cek pembayaran) |
| POST | `/invoices/:id/pay-cash` | (auth) | Pilih bayar tunai → upload bukti → admin konfirmasi |
| GET | `/invoices/admin/all?status=` | ADMIN | Semua tagihan pelanggan |
| GET | `/invoices/admin/overdue-summary` | ADMIN | Ringkasan tagihan lewat tempo (penerima/tagihan/total) |
| POST | `/invoices/admin/remind-overdue` | ADMIN | Kirim WA pengingat massal ke pelanggan dengan tagihan lewat tempo (dedup per user, audit `wa.invoice_reminder`) |

Pelunasan tagihan (QRIS otomatis / konfirmasi tunai admin) otomatis memperpanjang langganan +30 hari dan mengaktifkan kembali user yang ditangguhkan.

### Portal Publik (Captive Portal) — `/portal` (TANPA auth)
Halaman tanpa akun untuk pengguna hotspot. Semua endpoint menolak 403 bila `portalEnabled` nonaktif.

| Method | Path | Keterangan |
|---|---|---|
| GET | `/portal/info` | Branding + status pembelian portal |
| GET | `/portal/vouchers` | Katalog paket online (stok = voucher AVAILABLE non-fisik) |
| GET | `/portal/voucher/:code` | Cek status voucher + sesi aktif di router |
| POST | `/portal/buy` | Beli tanpa akun (transaksi atas nama user `walk-in`, `guestName`/`guestPhone` opsional) |
| GET | `/portal/buy/:trxId/status` | Status pembelian (dipolling halaman) |
| POST | `/portal/chat` | Chatbot support AI tanpa akun: jawab harga/paket/cara pakai + cek voucher via aksi JSON; rate-limit 10 pesan/10 menit/IP; gate `portalEnabled` + `aiEnabled` |
| POST | `/portal/troubleshoot` | Troubleshooting assistant: AI pandu diagnosis internet bertahap (perangkat → restart → perangkat lain → cek voucher) dengan auto-cek voucher dari kode; gate sama |

Setelah QRIS dibayar, worker melunasi dan halaman menampilkan kode voucher. Halaman frontend: `/portal`.

### WhatsApp Gateway (wa-express)
Notifikasi WhatsApp otomatis dikirim melalui service lokal `E:\CODER\wa-express` (Baileys), bukan endpoint WAHA lama. Konfigurasi di Pengaturan: `whatsappEnabled`, `whatsappUrl`, `whatsappSession`, `whatsappApiKey` (alias `waha*` masih dibaca sebagai fallback migrasi). Adapter memanggil `POST {whatsappUrl}/api/messages/{whatsappSession}/send-text` dengan header `x-api-key` dan body `{ to: "628...", text }`. Session wa-express harus sudah dibuat dan berstatus `connected` (nama session sensitif huruf besar-kecil; instalasi user saat ini memakai `GnetAssistant`, bukan `default`); pairing QR/session lifecycle dikelola di proyek wa-express. Tidak ada preflight `check-exists` — status nomor ditentukan oleh endpoint pengiriman. Uji kirim dari UI: `POST /api/v1/admin/settings/test-wa` (body `phone`). Nomor dari profil dinormalisasi ke 62xxx. Pengiriman untuk voucher, top-up, tagihan, reminder/suspensi PPPoE, OTP 2FA, alert stok/churn/chat/AI tetap fail-safe — gateway mati tidak menggagalkan transaksi atau login (2FA fail-open).

### AI Assistant — `/admin/ai` (ADMIN)
Integrasi LLM provider-agnostic: mendukung **API kompatibel OpenAI** (`/chat/completions`) dan **Anthropic** (`/v1/messages`) — base URL, API key, dan model diatur lewat Pengaturan (`aiEnabled`, `aiProvider`, `aiBaseUrl`, `aiApiKey`, `aiModel`).

| Method | Path | Keterangan |
|---|---|---|
| POST | `/copilot` | Chat copilot: AI menjawab pertanyaan data dengan **tools read-only** (statistik, deret pendapatan, stok voucher, cari user, tagihan, audit) — tidak bisa aksi tulis |
| POST | `/summary` | Ringkasan harian naratif (dipanggil cron 07:00, atau manual) — dikirim ke WA admin bila gateway aktif |
| POST | `/test` | Uji koneksi AI dari Pengaturan |
| POST | `/smart-reply` | Saran balasan live chat: AI membaca 10 pesan terakhir dan mengusulkan 3 balasan (admin) |
| POST | `/draft-announcement` | AI menulis pengumuman dari poin kasar admin (judul + isi, gaya formal/santai/promosi) |
| POST | `/broadcast-wa` | Broadcast pesan WA ke user sesuai audience (ALL/CUSTOMER/RESELLER) — fail-safe + tercatat di audit log (`wa.broadcast`) |
| POST | `/user-insight` | Insight pelanggan: AI meringkas perilaku user (profil, pola pembayaran, engagement, rekomendasi) dari data nyata. Data dikumpulkan oleh `user-insight.service.ts` (transaksi, langganan, tagihan, voucher, login terakhir). |
| GET | `/package-insights` | Statistik penjualan per paket voucher + analisis AI: paket laris/menganggur, pola margin, rekomendasi harga |
| GET | `/monthly-report` | Laporan bulanan dengan narasi AI: omzet, perbandingan bulan lalu, breakdown per tipe, top reseller (cron tanggal 1 tiap bulan 07:15 ke WA admin) |
| GET | `/anomalies` | Deteksi penyalahgunaan: voucher dipakai >2 perangkat + **anomali lanjutan** (voucher terjual menganggur >7 hari, top-up mencurigakan 24 jam — bukti tunai ≥3x menggantung atau volume >Rp300.000/≥5x per user, lonjakan login gagal 30 menit) + analisis AI bila ada temuan |
| POST | `/natural-query` | Query bahasa natural untuk laporan: pertanyaan bebas → AI ekstrak filter → query database → jawaban + tabel (angka selalu dari data asli; fallback kata kunci deterministik) |
| GET | `/churn` | **Prediksi churn PPPoE**: skor risiko 0-100 deterministik per langganan (tagihan tertunggak & usianya, riwayat telat bayar, status suspensi, lama tak bayar, pelanggan baru) + narasi strategi retensi AI + total tagihan berisiko. Cron mingguan Senin 07:45 alert WA daftar risiko tinggi |
| POST | `/churn-remind` | Kirim WA penawaran perpanjangan/promo retensi ke pelanggan berisiko (tercatat audit `wa.churn_offer`) |

Semua error AI diterjemahkan menjadi pesan jelas (mis. "API Key AI belum diisi") dan tidak pernah 500 mentah. Copilot mencatat pemakaian ke audit log (`ai.copilot`).

**Deteksi penyalahgunaan**: cron harian 06:30 memeriksa sesi router — voucher yang dipakai lebih dari 2 perangkat berbeda memicu alert WA ke admin. Halaman admin: `/admin/anomalies`.

### Audit Log — `/admin/audit-logs` (ADMIN)
Jejak semua aksi penting (siapa, apa, kapan, IP). Penulisan memakai helper `audit()` yang **fail-safe** — kegagalan log tidak pernah menggagalkan operasi utama.

| Method | Path | Keterangan |
|---|---|---|
| GET | `/` | Daftar log (`page`, `pageSize`, `action`, `entity`, `userId`) |
| GET | `/actions` | Daftar aksi unik untuk filter UI |

Aksi yang dicatat: `auth.login`, `auth.change_password`, `user.create`, `user.update`, `user.reset_password`, `user.adjust_balance`, `cash.confirm`, `cash.reject`, `voucher.generate_batch`, `voucher.delete`, `voucher.mark_offline`, `voucher_profile.create/update`, `pppoe_profile.create/update`, `pppoe_subscription.create`, `info.create/update/delete`, `settings.update`, `settings.logo_upload`.

### Lain-lain
`GET /health` (tanpa prefix api) — health check.

**Cron backup database** (harian 03:00): `backup.service.ts` menjalankan mysqldump ke folder `backups/` (rotasi 7 dump terakhir, override `BACKUP_DIR`). **Cron prediksi churn** (Senin 07:45): alert WA daftar pelanggan PPPoE risiko tinggi. **Cron pembersihan voucher** (harian 05:30): voucher `USED` lebih dari `voucherCleanupDays` hari sejak dipakai dihapus usernya dari User Manager; record database tetap (`umDeleted=true`) untuk laporan. Logo dilayani statis di `/public/logo/*` dan `/api/v1/public/logo/*`.

## Contoh Penggunaan (curl)

```bash
BASE=http://127.0.0.1:3050/api/v1

# ── Login admin ─────────────────────────────────────────────
TOKEN=$(curl -s -X POST $BASE/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"admin","password":"Admin12345!"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['data']['accessToken'])")

# ── Profil & ganti password ─────────────────────────────────
curl $BASE/auth/me -H "Authorization: Bearer $TOKEN"
curl -X PATCH $BASE/auth/me -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Nama Baru","phone":"081234567890"}'
curl -X POST $BASE/auth/change-password -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"currentPassword":"Admin12345!","newPassword":"PasswordBaru123!"}'

# ── Pengaturan aplikasi ─────────────────────────────────────
curl $BASE/admin/settings -H "Authorization: Bearer $TOKEN"
curl -X PUT $BASE/admin/settings -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"appName":"WiFi Express","minTopupAmount":10000,"qrisActiveMinutes":5}'
curl -X POST $BASE/admin/settings/logo -H "Authorization: Bearer $TOKEN" \
  -F "file=@logo.svg;type=image/svg+xml"
curl -X DELETE $BASE/admin/settings/logo -H "Authorization: Bearer $TOKEN"

# ── Info / pengumuman ───────────────────────────────────────
curl -X POST $BASE/admin/infos -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"Promo","body":"Diskon 10% akhir bulan","audience":"ALL","isActive":true}'

# ── Statistik dashboard admin ────────────────────────────────
curl $BASE/admin/stats/dashboard -H "Authorization: Bearer $TOKEN"

# ── Kelola user ─────────────────────────────────────────────
curl -X POST $BASE/admin/users -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"username":"reseller2","email":"r2@tes.com","password":"Rahasia123!","role":"RESELLER","initialBalance":50000}'
curl -X POST $BASE/admin/users/<userId>/adjust-balance -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"amount":-25000,"note":"koreksi saldo"}'
curl -X POST $BASE/admin/users/<userId>/reset-password -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"password":"PasswordBaru123!"}'

# ── Beli voucher (sebagai customer) ─────────────────────────
CTOKEN=$(curl -s -X POST $BASE/auth/login -H "Content-Type: application/json" \
  -d '{"identifier":"customer","password":"Customer123!"}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['data']['accessToken'])")
curl $BASE/vouchers/catalog -H "Authorization: Bearer $CTOKEN"
curl -X POST $BASE/transactions/voucher -H "Authorization: Bearer $CTOKEN" \
  -H "Content-Type: application/json" \
  -d '{"profileId":"<profileId>","paymentMethod":"QRIS"}'
# → respons berisi qrisCode & finalAmount; pembayaran dicek otomatis worker

# ── Notifikasi ──────────────────────────────────────────────
curl $BASE/notifications -H "Authorization: Bearer $CTOKEN"
curl -X PATCH $BASE/notifications/read-all -H "Authorization: Bearer $CTOKEN"

# ── Live chat ───────────────────────────────────────────────
ADMIN_ID=$(curl -s $BASE/chat/partners -H "Authorization: Bearer $CTOKEN" \
  | python -c "import sys,json;print([u['id'] for u in json.load(sys.stdin)['data'] if u['role']=='ADMIN'][0])")
CONV=$(curl -s -X POST $BASE/chat/conversations -H "Authorization: Bearer $CTOKEN" \
  -H "Content-Type: application/json" -d "{\"partnerId\":\"$ADMIN_ID\"}" \
  | python -c "import sys,json;print(json.load(sys.stdin)['data']['conversationId'])")
curl -X POST $BASE/chat/conversations/$CONV/messages -H "Authorization: Bearer $CTOKEN" \
  -H "Content-Type: application/json" -d '{"body":"Halo admin!"}'
curl $BASE/chat/unread-count -H "Authorization: Bearer $TOKEN"   # sisi admin
```

## Alur Pembayaran

1. **QRIS**: POST transaksi → respons berisi `qrisCode` + `finalAmount` (harga + kode unik 3 digit yang dijamin tidak bentrok lintas transaksi aktif) → worker BullMQ menunggu gateway sampai batas `qrisActiveMinutes` → bila terbayar, pelunasan lewat `settleTransaction` dengan **unique constraint `gopayTrxId`** (satu pembayaran hanya bisa melunasi satu transaksi). **Kompatibel GoPay Gateway v2**: `create-qris` selalu dikirim `unique=false` agar nominal QRIS persis `finalAmount` (kode unik dikelola backend; tanpa ini gateway v2 menambah offset sendiri sehingga `check-payment` by amount tidak pernah cocok dan transaksi langsung salah EXPIRED).
2. **Telat bayar**: pembayaran yang datang setelah expired tetap dihormati selama 24 jam oleh cron rekonsiliasi → status `PAID_LATE`, barang tetap dikirim.
3. **Tunai (CASH)**: transaksi dibuat → user upload bukti → admin konfirmasi/tolak.
4. **Saldo**: khusus reseller; debit atomik dengan `SELECT ... FOR UPDATE` + mutasi saldo tercatat.
5. **Penjualan fisik**: voucher bertanda `isOffline` (dicetak/ditandai fisik) dikecualikan dari stok katalog dan semua jalur pembelian online (QRIS & saldo) agar tidak terjadi dobel jual.

## Catatan Keamanan

- Refresh token disimpan sebagai hash SHA-256 di DB, dirotasi tiap refresh, dan bisa dicabut.
- Upload bukti pembayaran divalidasi (ID aman, ekstensi dari mimetype) sebelum ditulis ke disk.
- Folder `uploads/` hanya mengekspos `logo/` secara statis; bukti pembayaran diambil via API dengan cek kepemilikan.
- Rate limit: login/register 5/menit, transaksi 10/menit, global 120/menit.
