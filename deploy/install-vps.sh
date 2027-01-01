#!/usr/bin/env bash
# =============================================================================
# WiFi Manager — instalasi & pembaruan otomatis di VPS (Ubuntu 22.04/24.04, Debian 12)
#
#   sudo bash deploy/install-vps.sh install   # pertama kali: sistem, DB, nginx, HTTPS, build, PM2
#   sudo bash deploy/install-vps.sh update    # tarik kode terbaru, migrasi, build ulang, reload
#   sudo bash deploy/install-vps.sh status    # status proses & health check
#
# Arsitektur di VPS:
#   nginx (80/443) ── "/"                ──► 127.0.0.1:3051  (Next.js)
#                   ── "/api/v1/", "/socket.io/", "/health"
#                                        ──► 127.0.0.1:3050  (Express)
#   gopay-gateway :3044 hanya internal (dipanggil backend); panel admin :3045 via SSH tunnel.
#
# Bisa dijalankan ulang: file .env yang sudah ada tidak pernah ditimpa.
# Konfigurasi (domain, direktori, user) disimpan di /etc/wifi-manager/deploy.conf.
# =============================================================================
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/xxxmisters-a11y/wifi-manager-userman.git}"
BRANCH="${BRANCH:-main}"
CONF_FILE="${CONF_FILE:-/etc/wifi-manager/deploy.conf}"

BACKEND_PORT="${BACKEND_PORT:-3050}"
FRONTEND_PORT="${FRONTEND_PORT:-3051}"
GOPAY_PORT="${GOPAY_PORT:-3044}"
ADMIN_CRED_FILE="/root/wifi-manager-credentials.txt"

log()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mPERINGATAN:\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

rand_hex() { openssl rand -hex "$1"; }

need_root() {
  [[ $EUID -eq 0 ]] || die "Jalankan dengan sudo: sudo bash deploy/install-vps.sh $1"
  [[ -f /etc/os-release ]] || die "Skrip hanya mendukung Ubuntu/Debian."
  grep -q -E 'ID=(ubuntu|debian)' /etc/os-release || die "Skrip hanya mendukung Ubuntu/Debian."
}

# Tanya nilai; pakai default bila tidak ada tty atau user tekan Enter.
prompt() { # prompt "pertanyaan" default nama_var
  local answer=""
  if [[ -t 0 ]]; then read -r -p "$1 [$2]: " answer || true; fi
  printf -v "$3" '%s' "${answer:-$2}"
}

# Jalankan perintah sebagai user aplikasi (bukan root) di dalam APP_DIR.
as_app() { sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR' && $*"; }
# Sama, tetapi di dalam APP_DIR/<subdir>: as_app_dir gopay-gateway "npm ci"
as_app_dir() { sudo -u "$APP_USER" -H bash -c "cd '$APP_DIR/$1' && ${*:2}"; }
# Proses PM2 berjalan di bawah user aplikasi (daemon PM2 terpisah dari root).
pm2_app() { sudo -u "$APP_USER" -H pm2 "$@"; }

# Tulis file rahasia: milik user aplikasi, mode 600.
write_private() { # write_private path <<EOF ... EOF
  local tmp
  tmp="$(mktemp)"
  cat > "$tmp"
  chown "$APP_USER:$APP_USER" "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$1"
}

load_or_ask_config() {
  if [[ -f "$CONF_FILE" ]]; then
    # shellcheck disable=SC1090
    source "$CONF_FILE"
    log "Konfigurasi dibaca dari $CONF_FILE (domain: $DOMAIN)"
    return
  fi

  echo
  echo "Konfigurasi instalasi (tersimpan di $CONF_FILE, cukup sekali):"
  prompt "Domain yang mengarah ke VPS ini" "wifi.contoh.id" DOMAIN
  DOMAIN="${DOMAIN,,}"
  [[ "$DOMAIN" =~ ^([a-z0-9-]+\.)+[a-z]{2,}$ ]] || die "Domain tidak valid: $DOMAIN"
  prompt "Direktori aplikasi" "/opt/wifi-manager" APP_DIR
  prompt "User sistem untuk menjalankan aplikasi" "wifiadmin" APP_USER
  prompt "Email untuk Let's Encrypt (kosong = tanpa email)" "" SSL_EMAIL

  mkdir -p "$(dirname "$CONF_FILE")"
  cat > "$CONF_FILE" <<EOF
DOMAIN="$DOMAIN"
APP_DIR="$APP_DIR"
APP_USER="$APP_USER"
SSL_EMAIL="$SSL_EMAIL"
EOF
  chmod 600 "$CONF_FILE"
}

# ----------------------------------------------------------------------------- install
step_system_packages() {
  log "Memasang paket sistem (nginx, MariaDB, Redis, certbot)…"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y curl git nginx mariadb-server redis-server ufw \
    ca-certificates gnupg openssl certbot python3-certbot-nginx sudo
}

step_node() {
  local major=0
  command -v node >/dev/null && major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ $major -lt 22 ]]; then
    log "Memasang Node.js 22 (gopay-gateway butuh >= 22.5)…"
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y nodejs
  fi
  log "Node $(node -v), npm $(npm -v)"
  command -v pm2 >/dev/null || npm install -g pm2
}

step_app_user() {
  if ! id -u "$APP_USER" >/dev/null 2>&1; then
    log "Membuat user sistem '$APP_USER'…"
    useradd --system --create-home --shell /bin/bash --home-dir "/home/$APP_USER" "$APP_USER"
  fi
  APP_HOME="$(getent passwd "$APP_USER" | cut -d: -f6)"
}

step_clone() {
  log "Mengambil kode dari $REPO_URL…"
  if [[ -d "$APP_DIR/.git" ]]; then
    # Bisa jadi di-clone duluan sebagai root → serahkan ke user aplikasi
    if [[ "$(stat -c %U "$APP_DIR")" != "$APP_USER" ]]; then
      chown -R "$APP_USER:$APP_USER" "$APP_DIR"
    fi
    as_app "git pull --ff-only origin $BRANCH"
  else
    mkdir -p "$APP_DIR"
    chown "$APP_USER:$APP_USER" "$APP_DIR"
    sudo -u "$APP_USER" -H git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
  fi
}

step_mariadb() {
  log "Menyiapkan MariaDB & Redis…"
  systemctl enable --now mariadb
  systemctl enable --now redis-server

  # Kredensial DB sudah ada di .env → tidak membuat ulang.
  [[ -f "$APP_DIR/backend/.env" ]] && return 0

  DB_PASS="$(rand_hex 16)"
  mysql <<SQL
CREATE DATABASE IF NOT EXISTS wifi_manager CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS wifi_manager_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'wifi_manager'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON wifi_manager.* TO 'wifi_manager'@'localhost';
GRANT ALL PRIVILEGES ON wifi_manager_shadow.* TO 'wifi_manager'@'localhost';
FLUSH PRIVILEGES;
SQL
}

step_nginx() {
  log "Menulis konfigurasi nginx untuk $DOMAIN…"
  rm -f /etc/nginx/sites-enabled/default
  cat > /etc/nginx/sites-available/wifi-manager <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    client_max_body_size 10m;

    # Backend API
    location /api/v1/ {
        proxy_pass http://127.0.0.1:$BACKEND_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }

    # WebSocket Socket.IO (live chat)
    location /socket.io/ {
        proxy_pass http://127.0.0.1:$BACKEND_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location = /health {
        proxy_pass http://127.0.0.1:$BACKEND_PORT/health;
        proxy_set_header Host \$host;
    }

    # Frontend Next.js
    location / {
        proxy_pass http://127.0.0.1:$FRONTEND_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF
  ln -sf /etc/nginx/sites-available/wifi-manager /etc/nginx/sites-enabled/wifi-manager
  nginx -t
  systemctl enable --now nginx
  systemctl reload nginx
}

# HTTPS lewat Let's Encrypt; bila gagal (DNS belum mengarah) lanjut dengan HTTP.
step_ssl() {
  SCHEME="http"
  [[ -d "/etc/letsencrypt/live/$DOMAIN" ]] && SCHEME="https"

  # Selalu dipanggil: file nginx baru saja ditimpa (hanya blok 80), certbot yang
  # memasang blok 443 + redirect. Bila sertifikat sudah ada, certbot memasangnya ulang.
  local email_arg=(--register-unsafely-without-email)
  [[ -n "${SSL_EMAIL:-}" ]] && email_arg=(-m "$SSL_EMAIL")
  if certbot --nginx -d "$DOMAIN" -n --agree-tos --redirect "${email_arg[@]}"; then
    SCHEME="https"
  else
    if [[ $SCHEME == "https" ]]; then
      warn "Sertifikat ada tapi certbot gagal memasangnya — cek: certbot certificates; nginx -t"
    else
      warn "Certbot gagal (DNS belum mengarah ke VPS ini?). Aplikasi berjalan di http://$DOMAIN."
      warn "Setelah DNS benar, jalankan ulang: sudo bash $APP_DIR/deploy/install-vps.sh install"
    fi
    SCHEME="http"
  fi
  log "Skema akses: $SCHEME"
}

step_envs() {
  # Kredensial MikroTik: tanya sekali, bisa diubah nanti di backend/.env
  if [[ ! -f "$APP_DIR/backend/.env" ]]; then
    echo
    echo "Kredensial MikroTik (opsional — kosongkan bila belum siap, isi nanti di backend/.env):"
    prompt "  Host/address RouterOS" "" MT_HOST
    prompt "  Port API" "8729" MT_PORT
    prompt "  User" "admin" MT_USER
    prompt "  Password" "" MT_PASS
  fi

  # GoPay Gateway: .env dibuat dari contoh dengan kunci acak.
  if [[ ! -f "$APP_DIR/gopay-gateway/.env" ]]; then
    GOPAY_KEY="$(rand_hex 16)"
    cp "$APP_DIR/gopay-gateway/.env.example" "$APP_DIR/gopay-gateway/.env"
    sed -i \
      -e "s|^API_KEY=.*|API_KEY=$GOPAY_KEY|" \
      -e "s|^ADMIN_SESSION_SECRET=.*|ADMIN_SESSION_SECRET=$(rand_hex 32)|" \
      -e "s|^WEBHOOK_SECRET=.*|WEBHOOK_SECRET=$(rand_hex 32)|" \
      -e "s|^WEBHOOK_ALLOW_PRIVATE=.*|WEBHOOK_ALLOW_PRIVATE=true|" \
      -e "s|^TRUST_PROXY=.*|TRUST_PROXY=0|" \
      "$APP_DIR/gopay-gateway/.env"
    chown "$APP_USER:$APP_USER" "$APP_DIR/gopay-gateway/.env"
    chmod 600 "$APP_DIR/gopay-gateway/.env"
  fi
  GOPAY_KEY="$(grep -E '^API_KEY=' "$APP_DIR/gopay-gateway/.env" | cut -d= -f2-)"

  if [[ ! -f "$APP_DIR/backend/.env" ]]; then
    log "Membuat backend/.env (secret JWT dibuat acak)…"
    write_private "$APP_DIR/backend/.env" <<EOF
NODE_ENV=production
PORT=$BACKEND_PORT
APP_NAME="WiFi Manager"
FRONTEND_URL=$SCHEME://$DOMAIN

DATABASE_URL="mysql://wifi_manager:$DB_PASS@127.0.0.1:3306/wifi_manager"
SHADOW_DATABASE_URL="mysql://wifi_manager:$DB_PASS@127.0.0.1:3306/wifi_manager_shadow"

REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=

JWT_ACCESS_SECRET=$(rand_hex 32)
JWT_REFRESH_SECRET=$(rand_hex 32)
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

COOKIE_DOMAIN=$DOMAIN
COOKIE_SECURE=$([[ $SCHEME == "https" ]] && echo true || echo false)

MIKROTIK_HOST=${MT_HOST:-127.0.0.1}
MIKROTIK_PORT=${MT_PORT:-8729}
MIKROTIK_USER=${MT_USER:-admin}
MIKROTIK_PASSWORD=${MT_PASS:-GANTI}
MIKROTIK_TLS=true

GOPAY_GATEWAY_URL=http://127.0.0.1:$GOPAY_PORT
GOPAY_GATEWAY_API_KEY=$GOPAY_KEY

UPLOAD_DIR=./uploads
MAX_UPLOAD_SIZE_MB=5

LOG_LEVEL=info
EOF
  else
    # Skema/domain bisa berubah (mis. HTTP → HTTPS setelah certbot berhasil belakangan).
    sed -i \
      -e "s|^FRONTEND_URL=.*|FRONTEND_URL=$SCHEME://$DOMAIN|" \
      -e "s|^COOKIE_DOMAIN=.*|COOKIE_DOMAIN=$DOMAIN|" \
      -e "s|^COOKIE_SECURE=.*|COOKIE_SECURE=$([[ $SCHEME == "https" ]] && echo true || echo false)|" \
      "$APP_DIR/backend/.env"
    chown "$APP_USER:$APP_USER" "$APP_DIR/backend/.env"
  fi

  if [[ ! -f "$APP_DIR/frontend/.env.local" ]]; then
    log "Membuat frontend/.env.local…"
    write_private "$APP_DIR/frontend/.env.local" <<EOF
NEXT_PUBLIC_API_URL=$SCHEME://$DOMAIN/api/v1
NEXT_PUBLIC_BACKEND_URL=$SCHEME://$DOMAIN
BACKEND_INTERNAL_URL=http://127.0.0.1:$BACKEND_PORT
EOF
  else
    sed -i \
      -e "s|^NEXT_PUBLIC_API_URL=.*|NEXT_PUBLIC_API_URL=$SCHEME://$DOMAIN/api/v1|" \
      -e "s|^NEXT_PUBLIC_BACKEND_URL=.*|NEXT_PUBLIC_BACKEND_URL=$SCHEME://$DOMAIN|" \
      "$APP_DIR/frontend/.env.local"
    chown "$APP_USER:$APP_USER" "$APP_DIR/frontend/.env.local"
  fi
}

# ----------------------------------------------------------------------------- build
build_backend() {
  log "Backend: dependensi, Prisma, migrasi, build…"
  as_app_dir backend "npm ci --no-audit --no-fund"
  as_app_dir backend "npx prisma migrate deploy"
  # Setelah migrasi: client di-generate ulang (npm ci juga sudah lewat postinstall)
  as_app_dir backend "npx prisma generate"
  as_app_dir backend "npm run build"
}

seed_admin() {
  [[ -f "$ADMIN_CRED_FILE" ]] && return 0
  log "Membuat akun admin pertama (password acak)…"
  ADMIN_PASS="$(rand_hex 12)"
  as_app_dir backend "SEED_ADMIN_PASSWORD='$ADMIN_PASS' npm run seed"
  umask 077
  cat > "$ADMIN_CRED_FILE" <<EOF
WiFi Manager — kredensial awal (dibuat $(date -Is))
URL     : $SCHEME://$DOMAIN
Username: admin
Password: $ADMIN_PASS

Panel admin GoPay Gateway (http://127.0.0.1:3045, lewat SSH tunnel):
  ssh -L 3045:127.0.0.1:3045 root@$DOMAIN
  Gunakan setup awal di browser, atau: sudo -u $APP_USER bash -c 'cd $APP_DIR/gopay-gateway && npm run reset-admin'
EOF
  chmod 600 "$ADMIN_CRED_FILE"
  log "Kredensial admin disimpan di $ADMIN_CRED_FILE"
}

build_frontend() {
  # `next build` menulis ke .next/ yang dipakai `next start` → hentikan dulu.
  pm2_app describe wifi-frontend >/dev/null 2>&1 && pm2_app stop wifi-frontend >/dev/null
  log "Frontend: dependensi & build…"
  as_app_dir frontend "npm ci --no-audit --no-fund"
  as_app_dir frontend "npm run build"
}

build_gopay() {
  [[ -f "$APP_DIR/gopay-gateway/.env" ]] || return 0
  log "GoPay Gateway: dependensi…"
  as_app_dir gopay-gateway "npm ci --no-audit --no-fund"
}

step_pm2() {
  log "Menjalankan lewat PM2 (user $APP_USER)…"
  for d in backend frontend gopay-gateway; do
    mkdir -p "$APP_DIR/$d/logs" "$APP_DIR/backend/uploads" "$APP_DIR/backend/backups"
    mkdir -p "$APP_DIR/gopay-gateway/data"
  done
  chown -R "$APP_USER:$APP_USER" "$APP_DIR/backend/logs" "$APP_DIR/frontend/logs" \
    "$APP_DIR/gopay-gateway/logs" "$APP_DIR/backend/uploads" "$APP_DIR/backend/backups" \
    "$APP_DIR/gopay-gateway/data"

  local eco="$APP_DIR/deploy/ecosystem.config.cjs"
  if pm2_app describe wifi-backend >/dev/null 2>&1; then
    pm2_app start "$eco" --only wifi-frontend
    pm2_app reload "$eco"
  else
    pm2_app start "$eco"
  fi
  pm2_app save
  # Tanpa systemd (mis. kontainer) boot otomatis tidak tersedia — bukan alasan gagal.
  if pm2 startup systemd -u "$APP_USER" --hp "$APP_HOME" >/dev/null; then
    log "PM2: boot otomatis aktif (systemd pm2-$APP_USER)"
  else
    warn "pm2 startup gagal (tanpa systemd?) — aplikasi tidak otomatis jalan setelah reboot."
  fi
}

step_firewall() {
  if ufw status | grep -q "Status: active"; then
    ufw allow OpenSSH
    ufw allow 80,443/tcp
    return 0
  fi
  local answer=""
  if [[ -t 0 ]]; then read -r -p "Aktifkan firewall UFW sekarang (port 22, 80, 443 saja)? [y/N]: " answer || true; fi
  [[ "$answer" =~ ^[Yy]$ ]] || { log "UFW tidak diaktifkan (port 3050/3044 terbuka dari luar bila tanpa firewall)."; return 0; }
  ufw allow OpenSSH
  ufw allow 80,443/tcp
  ufw --force enable
}

step_health() {
  log "Health check…"
  local ok=1 i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS -m 5 "http://127.0.0.1:$BACKEND_PORT/health" >/dev/null 2>&1; then ok=0; break; fi
    sleep 3
  done
  [[ $ok -eq 0 ]] && log "backend  : OK  http://127.0.0.1:$BACKEND_PORT/health" \
    || warn "backend belum merespons — cek: sudo -u $APP_USER pm2 logs wifi-backend"
  curl -fsS -m 10 -o /dev/null "http://127.0.0.1:$FRONTEND_PORT/" \
    && log "frontend : OK  http://127.0.0.1:$FRONTEND_PORT/" \
    || warn "frontend belum merespons — cek: sudo -u $APP_USER pm2 logs wifi-frontend"
  if [[ -f "$APP_DIR/gopay-gateway/.env" ]]; then
    curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$GOPAY_PORT/health" \
      && log "gopay    : OK  http://127.0.0.1:$GOPAY_PORT/health" \
      || warn "gopay-gateway belum merespons — cek: sudo -u $APP_USER pm2 logs gopay-gateway"
  fi
  curl -fsS -m 15 -o /dev/null "$SCHEME://$DOMAIN/health" \
    && log "publik   : OK  $SCHEME://$DOMAIN/" \
    || warn "domain belum bisa diakses dari VPS (DNS/HTTPS) — cek dari browser."
}

# ----------------------------------------------------------------------------- commands
cmd_install() {
  need_root install
  load_or_ask_config
  step_system_packages
  step_node
  step_app_user
  step_clone
  step_mariadb
  step_nginx
  step_ssl
  step_envs
  build_backend
  seed_admin
  build_frontend
  build_gopay
  step_pm2
  step_firewall
  step_health

  echo
  log "INSTALASI SELESAI — $SCHEME://$DOMAIN"
  echo "  Login admin : lihat $ADMIN_CRED_FILE (ganti password setelah login)"
  echo "  MikroTik    : pastikan MIKROTIK_* di $APP_DIR/backend/.env sudah benar lalu:"
  echo "                sudo -u $APP_USER pm2 restart wifi-backend"
  echo "  GoPay       : login sesi GoBiz sekali di VPS:"
  echo "                sudo -u $APP_USER bash -c 'cd $APP_DIR/gopay-gateway && npm run login'"
  echo "                lalu isi QRIS statis lewat panel admin (SSH tunnel, lihat file kredensial)"
  echo "  Perintah    : sudo bash $APP_DIR/deploy/install-vps.sh {update|status}"
}

cmd_update() {
  need_root update
  load_or_ask_config
  [[ -d "$APP_DIR/.git" ]] || die "Belum terinstal. Jalankan: sudo bash deploy/install-vps.sh install"
  SCHEME="http"; [[ -d "/etc/letsencrypt/live/$DOMAIN" ]] && SCHEME="https"
  step_app_user
  step_node
  step_clone
  step_mariadb
  step_envs
  build_backend
  build_frontend
  build_gopay
  step_pm2
  step_health
  echo
  log "PEMBARUAN SELESAI — $SCHEME://$DOMAIN"
}

cmd_status() {
  load_or_ask_config
  pm2 list
  curl -fsS -m 5 "http://127.0.0.1:$BACKEND_PORT/health" && echo
}

case "${1:-}" in
  install) cmd_install ;;
  update)  cmd_update ;;
  status)  cmd_status ;;
  *) echo "Pemakaian: sudo bash $0 {install|update|status}"; exit 1 ;;
esac
