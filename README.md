# WiFi Manager

Sistem manajemen WiFi / hotspot & PPPoE (voucher, billing, chat, AI admin) dengan arsitektur monorepo.

| Folder | Stack | Keterangan |
| --- | --- | --- |
| `backend/` | Node.js + TypeScript + Express + Prisma (MariaDB/MySQL) + Redis | API v1, worker pembayaran, integrasi MikroTik, WA (waha), pembukuan voucher |
| `frontend/` | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui | Dashboard admin, customer & reseller, portal hotspot, halaman cetak voucher, PWA |
| `gopay-gateway/` | Node.js + Express + SQLite | Gateway QRIS GoPay (GoBiz) + panel admin |
| `screenshots/` | — | Dokumentasi tampilan untuk `ROADMAP.md` |
| `start-services.bat` | — | Script menjalankan semua service di Windows |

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

## Catatan keamanan

`.env`, `uploads/`, database SQLite gateway, logs, dan dump backup **tidak** ikut di-commit.
Selalu isi `.env` lokal dari file `.env.example` masing-masing service.
