// PM2 process definitions. `cwd` is resolved from this file so the config works
// from any checkout location instead of hard-coding an absolute path.
const path = require("node:path");

const ROOT = __dirname;
const NODE_FLAGS = ["--disable-warning=ExperimentalWarning"];

module.exports = {
  apps: [
    {
      name: "gopay-gateway",
      script: "server.js",
      cwd: ROOT,
      node_args: NODE_FLAGS,
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "400M",
      restart_delay: 3000,
      max_restarts: 10,
      min_uptime: "20s",
      kill_timeout: 20000,
      // SIGTERM lets the gateway drain in-flight waits and close SQLite cleanly.
      kill_signal: "SIGTERM",
      env: {
        NODE_ENV: "production",
        PORT: 3044,
      },
      output: path.join(ROOT, "logs", "out.log"),
      error: path.join(ROOT, "logs", "error.log"),
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      time: true,
    },
    {
      name: "gopay-admin",
      script: "admin-server.js",
      cwd: ROOT,
      node_args: NODE_FLAGS,
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "250M",
      restart_delay: 2000,
      max_restarts: 10,
      min_uptime: "10s",
      env: {
        NODE_ENV: "production",
      },
      output: path.join(ROOT, "logs", "admin-out.log"),
      error: path.join(ROOT, "logs", "admin-error.log"),
      merge_logs: true,
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      time: true,
    },
    {
      // Periodic session health probe that pings Telegram when the token dies,
      // so a revocation is noticed even if the gateway process is wedged.
      name: "gopay-session-monitor",
      script: "monitor-session.js",
      cwd: ROOT,
      node_args: NODE_FLAGS,
      exec_mode: "fork",
      instances: 1,
      autorestart: false,
      watch: false,
      cron_restart: "*/15 * * * *",
      env: {
        NODE_ENV: "production",
      },
      output: path.join(ROOT, "logs", "session-monitor.log"),
      error: path.join(ROOT, "logs", "session-monitor-error.log"),
      merge_logs: true,
      time: true,
    },
  ],
};