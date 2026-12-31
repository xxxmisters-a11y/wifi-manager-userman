// Definisi proses PM2 untuk VPS (dipakai deploy/install-vps.sh).
// `cwd` di-resolve relatif file ini agar berlaku dari checkout mana pun.
// Proses gopay-gateway hanya didaftarkan bila gopay-gateway/.env sudah ada.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const BACKEND = path.join(ROOT, "backend");
const FRONTEND = path.join(ROOT, "frontend");
const GOPAY = path.join(ROOT, "gopay-gateway");

const common = {
  exec_mode: "fork",
  instances: 1,
  autorestart: true,
  watch: false,
  merge_logs: true,
  time: true,
  log_date_format: "YYYY-MM-DD HH:mm:ss Z",
};

const apps = [
  {
    ...common,
    name: "wifi-backend",
    cwd: BACKEND,
    script: "dist/server.js",
    // dist/ hanya ada setelah `npm run build`
    env: { NODE_ENV: "production" },
    max_memory_restart: "512M",
    restart_delay: 3000,
    output: path.join(BACKEND, "logs", "out.log"),
    error: path.join(BACKEND, "logs", "error.log"),
  },
  {
    ...common,
    name: "wifi-frontend",
    cwd: FRONTEND,
    script: "node_modules/next/dist/bin/next",
    args: "start -p 3051 -H 127.0.0.1",
    env: { NODE_ENV: "production" },
    max_memory_restart: "768M",
    restart_delay: 3000,
    output: path.join(FRONTEND, "logs", "out.log"),
    error: path.join(FRONTEND, "logs", "error.log"),
  },
];

// Gateway GoPay memakai ecosystem sendiri (3 proses: gateway, admin, monitor).
if (fs.existsSync(path.join(GOPAY, ".env"))) {
  apps.push(...require(path.join(GOPAY, "ecosystem.config.cjs")).apps);
}

module.exports = { apps };
