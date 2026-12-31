# WiFi Manager

Sistem manajemen WiFi / hotspot & PPPoE (voucher, billing, chat, AI admin) dengan arsitektur monorepo.

| Folder | Stack | Keterangan |
| --- | --- | --- |
| `backend/` | Node.js + TypeScript + Express + Prisma (MariaDB/MySQL) + Redis | API v1, worker pembayaran, integrasi MikroTik, WA (waha), pembukuan voucher |
| `frontend/` | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui | Dashboard admin, customer & reseller, portal hotspot, halaman cetak voucher, PWA |
| `gopay-gateway/` | Node.js + Express + SQLite | Gateway QRIS GoPay (GoBiz) + panel admin |
| `screenshots/` | — | Dokumentasi tampilan untuk `ROADMAP.md` |
| `start-services.bat` | — | Script menjalankan semua service di Windows |
| `deploy/` | — | `install-vps.sh` (instalasi otomatis di VPS) + `ecosystem.config.cjs` (PM2) |

## Setup singkat

1. **Backend**
   ```bash
   cd backend
   cp .env.example .env      # isi kredensial lokal
   npm install
   npx prisma migrate dev
   npm run dev
   ```
2. **Frontend**
   ```bash
   cd frontend
   cp .env.example .env.local  # atau buat .env.local manual
   npm install
   npm run dev
   ```
3. **GoPay Gateway**
   ```bash
   cd gopay-gateway
   cp .env.example .env
   npm install
   npm start
   ```

> **Redis** dan **MariaDB** harus berjalan sebelum backend. Di Windows gunakan `start-services.bat`.
> Redis binary & backup DB tidak di-commit (lihat `.gitignore`).

## Deploy ke VPS (otomatis)

Satu skrip untuk **Ubuntu 22.04/24.04 atau Debian 12**, dijalankan sebagai root. Skrip memasang semua
kebutuhan (Node.js 22, MariaDB, Redis, nginx, Let's Encrypt, PM2), lalu men-build dan menjalankan
backend, frontend, dan gopay-gateway di bawah user sistem tersendiri (bukan root).

**Prasyarat:** VPS baru dengan akses root, dan **domain sudah mengarah (A record) ke IP VPS**.

```bash
apt update && apt install -y git
git clone https://github.com/xxxmisters-a11y/wifi-manager-userman.git /opt/wifi-manager
cd /opt/wifi-manager
sudo bash deploy/install-vps.sh install    # pertama kali
sudo bash deploy/install-vps.sh update     # setiap ada perubahan kode
sudo bash deploy/install-vps.sh status     # status proses & health check
```

| Perintah | Yang dilakukan |
| --- | --- |
| `install` | Paket sistem, Node 22, user aplikasi, clone, database + user MariaDB, nginx, HTTPS (certbot), menulis `.env` (secret acak), `prisma migrate deploy`, build, seed admin, PM2 + boot otomatis, firewall (opsional) |
| `update` | `git pull`, `npm ci`, migrasi, build ulang, `pm2 reload` |
| `status` | `pm2 list` + health check backend |

Aman dijalankan ulang: file `.env` yang sudah ada **tidak pernah ditimpa**. Domain, direktori, dan
user aplikasi ditanyakan sekali lalu disimpan di `/etc/wifi-manager/deploy.conf`.

**Arsitektur di VPS**

```
nginx :80/:443 ── "/"                              ──► 127.0.0.1:3051  (Next.js)
                ── "/api/v1/", "/socket.io/",
                   "/health"                       ──► 127.0.0.1:3050  (Express)
gopay-gateway :3044  → hanya internal (dipanggil backend); panel admin :3045 lewat SSH tunnel
```

**Setelah instalasi**

- Login admin pertama: lihat `/root/wifi-manager-credentials.txt` (password dibuat acak; ganti setelah login).
- MikroTik: pastikan `MIKROTIK_*` di `backend/.env` benar, lalu `sudo -u <user> pm2 restart wifi-backend`.
  RouterOS harus dapat dijangkau dari VPS (API port 8729).
- GoPay: login sesi GoBiz sekali di VPS, lalu isi QRIS statis lewat panel admin:
  ```bash
  sudo -u <user> bash -c 'cd /opt/wifi-manager/gopay-gateway && npm run login'
  ssh -L 3045:127.0.0.1:3045 root@VPS        # lalu buka http://127.0.0.1:3045
  ```
- Log & proses: `sudo -u <user> pm2 logs wifi-backend` · `pm2 list` · `pm2 restart wifi-frontend`.

**Variabel lingkungan khusus deploy**

| Variabel | File | Kegunaan |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` | Base URL API yang dipakai browser (`https://domain/api/v1`) |
| `NEXT_PUBLIC_BACKEND_URL` | `frontend/.env.local` | Origin WebSocket live chat (`https://domain`) |
| `BACKEND_INTERNAL_URL` | `frontend/.env.local` | Tujuan proxy `/api/proxy/*` di Next (default `http://127.0.0.1:3050`; dibaca saat `next build`) |
| `COOKIE_DOMAIN`, `COOKIE_SECURE` | `backend/.env` | Cookie refresh token — `COOKIE_SECURE=true` bila HTTPS |

Ke tiga nilai frontend dan tujuan proxy **tertanam saat build**, jadi mengubahnya memerlukan
`npm run build` ulang di `frontend/` (atau jalankan `install-vps.sh update`).

> VPS minimal 2 GB RAM (atau 1 GB + swap) — `next build` dapat kehabisan memori.

## Catatan keamanan

`.env`, `uploads/`, database SQLite gateway, logs, dan dump backup **tidak** ikut di-commit.
Selalu isi `.env` lokal dari file `.env.example` masing-masing service.
