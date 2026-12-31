# GoPay Gateway

Gateway QRIS dinamis untuk merchant GoBiz/GoPay: membuat QRIS bertagihan tepat, memverifikasi pembayaran masuk secara idempoten, dan mengirim webhook ke backend Anda.

Dirancang untuk berjalan lama tanpa pengawasan: order tersimpan di SQLite, pencocokan pembayaran tahan restart, dan kegagalan session memicu alert alih-alih diam-diam berhenti bekerja.

---

## Daftar Isi

1. [Kenapa versi ini](#1-kenapa-versi-ini)
2. [Arsitektur](#2-arsitektur)
3. [Instalasi](#3-instalasi)
4. [Konfigurasi](#4-konfigurasi)
5. [Menjalankan](#5-menjalankan)
6. [API Reference](#6-api-reference)
7. [Alur Integrasi](#7-alur-integrasi)
8. [Webhook](#8-webhook)
9. [Admin Panel](#9-admin-panel)
10. [Operasional](#10-operasional)
11. [Keamanan](#11-keamanan)
12. [Batasan & Risiko](#12-batasan--risiko)
13. [Troubleshooting](#13-troubleshooting)

---

## 1. Kenapa versi ini

Versi sebelumnya berjalan, tetapi menyimpan seluruh state di memori dan mencocokkan pembayaran hanya berdasarkan nominal. Itu menghasilkan beberapa masalah nyata:

| Masalah lama | Dampak | Perbaikan |
|---|---|---|
| Pencocokan hanya by nominal | Dua order Rp10.000 → satu transfer melunasi keduanya | Kode unik per order (`+1..+99`), dijamin unik oleh indeks database |
| Tidak ada penyimpanan order | Restart = semua order hilang | Order, pembayaran, dan webhook tersimpan di SQLite (WAL) |
| `waitForPayment` per request | N klien paralel = N× polling ke GoBiz, risiko akun dibatasi | Satu poller tunggal untuk seluruh proses |
| Tidak ada retry/backoff | Session mati → loop error tanpa henti | Backoff berjitter, alert, dan pemulihan token otomatis |
| Tidak ada idempotensi | Transaksi yang sama bisa terhitung dua kali | `payments.tx_id` sebagai primary key |
| Endpoint admin tidak ada | Tombol di panel menghasilkan 404 | Panel ditulis ulang lengkap dengan audit log |
| API key dibandingkan dengan `!==` | Rentan timing attack, tidak bisa dirotasi | Konstanta-waktu + tabel key dengan scope |

---

## 2. Arsitektur

```
                    ┌──────────────────────┐
  backend toko ────►│  server.js (gateway)  │
                    │  Express, port 3044   │
                    └──────────┬───────────┘
                               │
        ┌──────────────────────┼──────────────────────┐
        ▼                      ▼                      ▼
   ┌─────────┐          ┌────────────┐         ┌─────────────┐
   │ orders  │          │  poller    │         │ dispatcher  │
   │ service │◄─────────│ (1x global)│         │  webhook    │
   └────┬────┘          └─────┬──────┘         └──────┬──────┘
        │                     │                       │
        ▼                     ▼                       ▼
   ┌──────────────────────────────────────────────────────────┐
   │                   SQLite (data/gopay.db)                 │
   │  orders · payments · webhook_deliveries · api_keys       │
   │  audit_log · settings · alerts · admin_sessions          │
   └──────────────────────────────────────────────────────────┘
                               ▲
                    ┌──────────┴───────────┐
                    │  admin-server.js     │
                    │  port 3045 (loopback)│
                    └──────────────────────┘
```

Modul:

| File | Tanggung jawab |
|---|---|
| `server.js` | Transport HTTP: route, auth, rate limit, error mapping |
| `src/orders.js` | Siklus hidup order, alokasi nominal unik, pencocokan pembayaran |
| `src/poller.js` | Poller tunggal dengan backoff dan metrik |
| `src/gopay.js` | Fasad SDK: timeout, retry, deteksi 401, reload token |
| `src/qris.js` | TLV parser/builder QRIS + CRC-16/CCITT |
| `src/webhook.js` | Penjadwalan, HMAC, retry, guard SSRF |
| `src/db.js` | Skema, migrasi, semua query |
| `src/adminauth.js` | Password scrypt, sesi, proteksi CSRF |
| `admin-server.js` | Panel admin (bind 127.0.0.1) |

Gerbang (gate) yang dijalankan sebelum perubahan dianggap selesai: `npm test` (51 tes) dan boot bersih tanpa warning.

---

## 3. Instalasi

Prasyarat: **Node.js ≥ 22.5** (memakai `node:sqlite` bawaan, tanpa build tool native).

```bash
git clone <repo> gopay-gateway
cd gopay-gateway
npm install

cp .env.example .env
# isi API_KEY (openssl rand -hex 32) dan QRIS_STATIC
```

Login GoPay pertama kali:

```bash
npm run login
```

Tempelkan nomor HP (tanpa `0` di depan), lalu kode OTP. Token tersimpan di `.gobiz-cache.json`.

---

## 4. Konfigurasi

Semua variabel ada di `.env.example` dengan komentar. Yang paling sering dipakai:

| Variabel | Default | Keterangan |
|---|---|---|
| `PORT` | `3044` | Port gateway |
| `API_KEY` | — | **Wajib**, min 32 karakter di production |
| `QRIS_STATIC` | — | QRIS statis GoBiz; bisa diisi lewat panel |
| `ADMIN_PORT` | `3045` | Panel admin (loopback saja) |
| `ORDER_TTL_MS` | `300000` | Masa berlaku order |
| `UNIQUE_OFFSET_MIN/MAX` | `1`/`99` | Rentang kode unik |
| `POLL_INTERVAL_MS` | `7000` | Interval polling pembayaran |
| `WEBHOOK_SECRET` | — | Kunci HMAC untuk webhook |

**Konfigurasi runtime.** Nilai yang diubah dari panel admin (QRIS, API key, Telegram, webhook secret, password) disimpan di tabel `settings`, bukan ditulis ke `.env`. Perubahan berlaku pada request berikutnya tanpa restart, dan panel tidak pernah menghapus komentar di `.env`.

**Urutan prioritas:** nilai dari panel → nilai di `.env`.

---

## 5. Menjalankan

### Development

```bash
npm run dev          # gateway
npm run dev:admin    # panel admin (terminal lain)
```

### Produksi (PM2)

```bash
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Tiga proses terdaftar: `gopay-gateway`, `gopay-admin`, dan `gopay-session-monitor` (probe kesehatan tiap 15 menit).

```bash
pm2 status
pm2 logs gopay-gateway
pm2 restart gopay-gateway
```

Gateway menangani `SIGTERM`: menghentikan poller, menyelesaikan request yang sedang berjalan, lalu menutup SQLite dengan rapi.

---

## 6. API Reference

Base URL: `http://localhost:3044`. Autentikasi lewat header `X-Api-Key`, `Authorization: Bearer <key>`, atau query `?api_key=`.

Rate limit default 240 request/menit per IP. Response menyertakan `X-RateLimit-*`, dan `429` menyertakan `Retry-After`.

### Health

`GET /health` — publik, tanpa auth.

```json
{ "status": "ok", "uptime": 128 }
```

`GET /v1/health` — butuh auth; memuat status upstream, poller, dan alert aktif.

### Order

**`POST /v1/orders`** — buat order.

| Field | Tipe | Wajib | Keterangan |
|---|---|---|---|
| `amount` | integer | ya | Nominal yang diminta (Rp) |
| `ref` | string | tidak | ID dari sistem Anda, unik |
| `ttl` | number | tidak | Detik |
| `ttl_ms` | number | tidak | Milidetik (menang atas `ttl`) |
| `webhook_url` | string | tidak | URL notifikasi pembayaran |
| `metadata` | object | tidak | Dikembalikan utuh di webhook |
| `unique` | boolean | tidak | Default `true`; matikan hanya bila Anda mengelola nominal sendiri |
| `include_image` | boolean | tidak | Sertakan PNG data URL |

```bash
curl -X POST http://localhost:3044/v1/orders \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"amount":10000,"ref":"INV-2026-001","webhook_url":"https://toko.example.com/hook"}'
```

```json
{
  "success": true,
  "data": {
    "id": "ord_9f3c1a...",
    "ref": "INV-2026-001",
    "amount": 10034,
    "base_amount": 10000,
    "unique_offset": 34,
    "status": "pending",
    "qris_code": "000201010212...6304ABCD",
    "expires_at": "2026-10-30T14:35:12.000Z",
    "urls": {
      "self": "/v1/orders/ord_9f3c1a...",
      "qr_png": "/v1/orders/ord_9f3c1a.../qr.png",
      "wait": "/v1/orders/ord_9f3c1a.../wait",
      "events": "/v1/orders/ord_9f3c1a.../events"
    }
  }
}
```

> **Penting:** pembeli harus membayar `amount` (10.034), bukan `base_amount` (10.000). Kode unik itulah yang membuat pencocokan pasti.

Endpoint order lainnya:

| Endpoint | Keterangan |
|---|---|
| `GET /v1/orders/:id` | Detail (bisa pakai `id` atau `ref`) |
| `GET /v1/orders?status=&q=&limit=&offset=` | Daftar dengan filter |
| `POST /v1/orders/:id/cancel` | Batalkan, lepas nominal |
| `GET /v1/orders/:id/qr.png?width=` | Gambar QRIS (PNG) |
| `GET /v1/orders/:id/wait?timeout_ms=` | Long-poll sampai lunas/kedaluwarsa |
| `GET /v1/orders/:id/events` | Server-Sent Events, realtime |

> **Lupa password panel?** `npm run reset-admin` — lihat [Operasional](#10-operasional).

**SSE** — pilihan terbaik untuk frontend: satu koneksi, tanpa polling.

```js
const es = new EventSource(`/v1/orders/${id}/events?api_key=${KEY}`);
es.addEventListener("status", (e) => console.log(JSON.parse(e.data).status));
es.addEventListener("done", (e) => { console.log("final:", JSON.parse(e.data)); es.close(); });
```

### Pembayaran & statistik

| Endpoint | Keterangan |
|---|---|
| `GET /v1/payments?limit=&offset=` | Ledger pembayaran yang terdeteksi |
| `GET /v1/stats` | Agregat order (hari ini, total, belum cocok) |
| `GET /v1/webhooks` | Status pengiriman webhook |

### Session

| Endpoint | Keterangan |
|---|---|
| `GET /v1/session` | `valid` / `invalid` + alasan |
| `POST /v1/session/reload` | Muat ulang token dari cache tanpa restart |

### API key management

| Endpoint | Scope | Keterangan |
|---|---|---|
| `GET /v1/keys` | admin | Daftar key |
| `POST /v1/keys` | admin | Buat key; plaintext dikembalikan **sekali** |
| `DELETE /v1/keys/:id` | admin | Cabut key |

Hanya key yang berasal dari `.env` boleh membuat key ber-scope `admin`.

### Kompatibilitas endpoint lama

Dipertahankan agar integrasi yang ada tidak perlu diubah:

| Endpoint lama | Padanan baru |
|---|---|
| `GET /token-status` | `GET /v1/session` |
| `GET /create-qris?amount=` | `POST /v1/orders` (tetap membuat order nyata) |
| `GET /check-payment?amount=&timeout=&tolerance=` | `GET /v1/orders/:id/wait` |
| `GET /transactions?days=&size=` | Feed langsung dari GoPay |

`/check-payment` sekarang memakai poller bersama, bukan membuat watcher baru per request.

---

## 7. Alur Integrasi

```
1. Pembeli checkout              → backend Anda membuat order
2. POST /v1/orders {amount, ref} → simpan order.id + data.amount
3. Tampilkan QR (base64 atau /qr.png) dengan nominal data.amount
4. Tunggu hasil:
     a. webhook ke /hook Anda   (disarankan), atau
     b. GET /v1/orders/:id/wait (long-poll), atau
     c. SSE /events             (frontend)
5. status = "paid" → tandai lunas, kirim barang
   status = "expired" → tandai kedaluwarsa
```

Aturan yang menyelamatkan uang Anda:

- **Selalu tampilkan `amount`, jangan `base_amount`.** Selisih beberapa rupiah itu sengaja.
- **Anggap webhook bisa datang lebih dari sekali.** Kunci idempoten: `order_id` atau `paid_tx_id`.
- **Verifikasi tanda tangan HMAC** sebelum memproses webhook.
- **Jangan membuat order untuk nominal yang sama secara paralel tanpa `ref`;** kode unik menangani ini, tetapi `ref` membuat rekonsiliasi lebih mudah.

### Contoh Node.js

```js
const BASE = "http://localhost:3044";
const KEY = process.env.GOPAY_GATEWAY_KEY;

async function createOrder(amount, ref) {
  const res = await fetch(`${BASE}/v1/orders`, {
    method: "POST",
    headers: { "X-Api-Key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ amount, ref, webhook_url: "https://toko.example.com/hook" }),
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.message);
  return json.data; // kirim data.amount + data.qris_code ke pembeli
}

async function waitPaid(id, timeoutMs = 120000) {
  const res = await fetch(`${BASE}/v1/orders/${id}/wait?timeout_ms=${timeoutMs}`, {
    headers: { "X-Api-Key": KEY },
  });
  return res.json();
}
```

### Contoh PHP

```php
<?php
$base = 'http://localhost:3044';
$key  = getenv('GOPAY_GATEWAY_KEY');

$ch = curl_init("$base/v1/orders");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => ["X-Api-Key: $key", 'Content-Type: application/json'],
  CURLOPT_POSTFIELDS => json_encode(['amount' => 10000, 'ref' => 'INV-001']),
]);
$res = json_decode(curl_exec($ch), true);
curl_close($ch);

if (!$res['success']) die($res['message']);
// tampilkan $res['data']['qris_code'], tagihkan $res['data']['amount']
```

---

## 8. Webhook

Dikirim saat order lunas. Retry otomatis dengan backoff berjitter hingga 8 percobaan (`WEBHOOK_MAX_ATTEMPTS`); setelah itu ditandai `failed` dan muncul sebagai alert di panel.

**Header:**

```
Content-Type: application/json
X-Gateway-Event: payment
X-Gateway-Signature: sha256=<hmac_sha256(body, WEBHOOK_SECRET)>
X-Gateway-Timestamp: 1793290315178
```

**Body:**

```json
{
  "id": "wh_1a2b3c4d5e",
  "event": "payment.paid",
  "created_at": "2026-10-30T12:00:00.000Z",
  "data": {
    "order_id": "ord_9f3c1a...",
    "ref": "INV-2026-001",
    "base_amount": 10000,
    "amount": 10034,
    "status": "paid",
    "paid_amount": 10034,
    "paid_at": "2026-10-30T11:59:40.000Z",
    "paid_tx_id": "01a15385-...",
    "expires_at": "2026-10-30T12:05:00.000Z",
    "metadata": { "invoice": "INV-2026-001" }
  }
}
```

**Verifikasi tanda tangan:**

```js
import crypto from "node:crypto";

function verify(rawBody, signatureHeader, secret) {
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signatureHeader ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

Balas `2xx` secepat mungkin (lakukan pekerjaan berat di antrean). `4xx` selain `408`/`429` dianggap gagal permanen dan tidak diulang.

Target privat/loopback diblokir secara default (`WEBHOOK_ALLOW_PRIVATE=false`) untuk mencegah SSRF; production juga mewajibkan `https`.

---

## 9. Admin Panel

```bash
npm run start:admin
# http://127.0.0.1:3045
```

Panel **hanya listen di `127.0.0.1`**. Akses dari luar lewat SSH tunnel:

```bash
ssh -L 3045:127.0.0.1:3045 user@vps
```

Saat pertama kali dibuka tanpa password, panel menampilkan form setup.

Halaman:

- **Dashboard** — status gateway/session, statistik hari ini, alert, order terbaru
- **Order** — daftar, filter, detail + QR, batalkan; ledger pembayaran masuk
- **Login Session** — kirim/verifikasi OTP; token baru langsung dipakai gateway
- **Konfigurasi** — QRIS, API key, Telegram, password, webhook secret, key tambahan, audit log
- **Log** — penampil log dengan filter, auto-refresh, alert terbuka

Keamanan panel: sesi tersimpan di database (bukan memori) sehingga tahan restart, `HttpOnly` + `SameSite=Strict`, header CSRF wajib untuk semua mutasi, rate limit login 20/15 menit, blokir 8 kegagalan per IP, dan audit log untuk setiap aksi.

---

## 10. Operasional

### Log

| Lokasi | Isi |
|---|---|
| `logs/app-YYYY-MM-DD.log` | Log terstruktur, rotasi harian, maks 10MB |
| `logs/out.log` | stdout PM2 |
| `logs/error.log` | stderr PM2 |

Rahasia (token, API key, header otorisasi) otomatis di-redaksi sebelum ditulis.

### Backup

```bash
# aman dilakukan saat proses berjalan (WAL)
sqlite3 data/gopay.db ".backup 'backup-$(date +%F).db'"
cp .gobiz-cache.json .gobiz-cache.json.bak
```

### Lupa password admin

Password disimpan sebagai hash scrypt, jadi tidak bisa dipulihkan — hanya bisa diganti. Alat reset menulis hash baru ke database (menang atas `.env`) dan mencabut semua sesi aktif:

```bash
npm run reset-admin
```

Alur interaktifnya: menampilkan sumber password saat ini, meminta password baru (kosongkan untuk dibuatkan otomatis 20 karakter), lalu meminta konfirmasi.

Varian non-interaktif:

```bash
# buatkan password acak, tampilkan sekali di layar
npm run reset-admin -- --generate --yes

# set password tertentu tanpa prompt
npm run reset-admin -- --password "PasswordBaruSaya123" --user admin --yes
```

> Jalankan dari direktori proyek dengan `DB_PATH` yang sama seperti proses panel. Jika panel memakai database lain (mis. `DB_PATH=data/test-boot.db`), set variabel itu juga agar yang diubah adalah database yang benar.

Setelah reset, login di panel lalu segera ganti password dari halaman **Konfigurasi** agar tidak ada password sementara yang tertinggal.

### Session habis

Gejala: dashboard menampilkan **Session: Tidak valid**, alert merah, notifikasi Telegram.

```bash
npm run login                      # login ulang
# atau: admin panel → Login Session (tanpa restart)
```

Jika memakai terminal, gateway otomatis memuat ulang token pada poll berikutnya. `pm2 restart` hanya perlu bila prosesnya benar-benar macet.

### Rekonsiliasi pembayaran tanpa order

Kalau ada pembayaran masuk yang tidak cocok (mis. nominal salah), pembayaran tetap dicatat dan muncul di **Order → Pembayaran Masuk** dengan label `Tanpa order`. Dana tidak hilang — hanya perlu dicocokkan manual.

### Monitoring eksternal

```bash
# uptime
*/5 * * * * curl -fsS http://localhost:3044/health > /dev/null || echo "gateway down"

# session (exit non-zero bila tidak valid)
*/15 * * * * cd /path/gopay-gateway && node monitor-session.js
```

---

## 11. Keamanan

| Area | Implementasi |
|---|---|
| Autentikasi API | Hash SHA-256 + perbandingan konstanta-waktu; key lama dirotasi tanpa restart |
| Scope | `read`, `write`, `admin`; key admin hanya bisa dibuat dari `.env` |
| Rate limit | Fixed-window per IP, header `Retry-After` |
| SSRF | Webhook ke IP privat/loopback ditolak; wajib https di production |
| CSRF | `SameSite=Strict` + header `X-Requested-With` wajib |
| Path traversal | Nama file log di-whitelist regex dan diverifikasi berada di dalam direktori log |
| Brute force | 8 kegagalan/15 menit per IP diblokir |
| Rahasia di log | Redaksi otomatis pola token/key |
| Error | Pesan internal tidak bocor ke klien; `request_id` untuk korelasi |
| Startup | Production menolak boot bila `API_KEY` < 32 karakter |

Yang **perlu** Anda lakukan:

- Jalankan di belakang HTTPS (nginx/Caddy) bila diakses dari internet.
- Isi `WEBHOOK_SECRET` dan verifikasi HMAC di sisi penerima.
- Batasi akses ke file `.env` dan `.gobiz-cache.json` (mode `0600`).
- Jangan buka port `3045` ke publik.

---

## 12. Batasan & Risiko

**SDK tidak resmi.** `gobiz-pay` memakai endpoint internal GoBiz. API tersebut dapat berubah sewaktu-waktu; bila itu terjadi, gateway perlu disesuaikan.

**Risiko pembatasan akun.** Polling terlalu agresif dapat memicu pembatasan. Default 7 detik dengan satu poller global sudah konservatif — jangan diturunkan jauh, dan jangan menjalankan beberapa instance gateway terhadap akun yang sama.

**Nominal unik punya batas.** Dengan rentang `+1..+99`, maksimal 99 order terbuka sekaligus per nominal dasar. Bila terlampaui, gateway mengembalikan `409` alih-alih menebak. Perbesar `UNIQUE_OFFSET_MAX` bila perlu.

**Pembayaran dengan nominal berbeda.** Jika pembeli mengubah nominal, pembayaran tidak akan cocok otomatis; ia muncul sebagai `unmatched` untuk direkonsiliasi manual. Ini disengaja: mencocokkan dengan toleransi besar berisiko melunasi order yang salah.

**Dana masuk ke akun Anda sendiri.** Gateway ini tidak memindahkan dana ke pihak ketiga.

**Kepatuhan.** Gunakan hanya untuk akun merchant milik Anda sendiri.

---

## 13. Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| `Session GoPay: Tidak valid` | Token dicabut/kedaluwarsa | Panel → Login Session, atau `npm run login` |
| `QRIS statis belum dikonfigurasi` | `QRIS_STATIC` kosong | Isi di panel → Konfigurasi |
| `Checksum QRIS tidak cocok` | String QRIS terpotong/salah | Salin ulang dari GoBiz |
| `409` saat buat order | Rentang kode unik untuk nominal itu penuh | Tunggu order expire, atau perbesar `UNIQUE_OFFSET_MAX` |
| `429` | Rate limit | Periksa `Retry-After`, atau naikkan `RATE_LIMIT_MAX` |
| Pembayaran tidak terdeteksi | Poller berhenti / session mati | Cek `/v1/health`; lihat `poller.running` |
| Webhook `failed` | Penerima menolak / URL tidak valid | Panel → lihat error, perbaiki endpoint, retry |
| `database is locked` | Dua proses menulis bersamaan | Normalnya ditangani `busy_timeout`; pastikan hanya satu instance gateway |
| Panel kosong / redirect loop | Cache browser lama | Hard reload; pastikan cookie `gopay_admin` ada |

Jalankan pemeriksaan cepat:

```bash
npm test                 # 51 tes
curl -s localhost:3044/health
curl -s -H "X-Api-Key: $API_KEY" localhost:3044/v1/health | jq
```

---

## Lisensi

MIT.