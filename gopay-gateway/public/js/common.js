/* Shared helpers: API client, toasts, formatting, nav shell. */

const API = {
  /**
   * `authRedirect: false` is required for probes that legitimately run while
   * logged out (login page, first-run setup) — otherwise a 401 bounces the
   * page back to itself in an endless reload loop.
   */
  async request(path, { method = "GET", body, silent = false, authRedirect = true } = {}) {
    const res = await fetch(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        // Required by the server for cookie-authenticated mutations (CSRF guard).
        "X-Requested-With": "fetch",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = { success: false, message: `Respons tidak valid (HTTP ${res.status})` };
    }

    if (res.status === 401 && authRedirect && !path.startsWith("/api/login")) {
      window.location.href = "/login.html";
      throw new Error("Sesi berakhir, silakan login ulang");
    }
    if (!res.ok && !payload.message) {
      payload.message = `Permintaan gagal (HTTP ${res.status})`;
    }
    if (!res.ok && !silent) {
      throw new Error(payload.message || `HTTP ${res.status}`);
    }
    return payload;
  },

  get: (path, opts) => API.request(path, opts),
  post: (path, body, opts) => API.request(path, { ...opts, method: "POST", body }),
  del: (path, opts) => API.request(path, { ...opts, method: "DELETE" }),
};

function toast(message, type = "info", ttl = 4200) {
  let host = document.getElementById("toasts");
  if (!host) {
    host = document.createElement("div");
    host.id = "toasts";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity .2s";
    setTimeout(() => el.remove(), 220);
  }, ttl);
}

const ok = (msg) => toast(msg, "success");
const err = (msg) => toast(msg, "error", 6000);

function formatRupiah(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "-";
  return `Rp${n.toLocaleString("id-ID")}`;
}

function formatNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("id-ID") : "-";
}

function formatTime(ms) {
  if (!ms) return "-";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function timeAgo(ms) {
  if (!ms) return "-";
  const diff = Date.now() - ms;
  if (diff < 0) {
    const future = Math.abs(diff);
    if (future < 60_000) return `${Math.round(future / 1000)}s lagi`;
    if (future < 3600_000) return `${Math.round(future / 60_000)}m lagi`;
    return `${Math.round(future / 3600_000)}j lagi`;
  }
  if (diff < 10_000) return "baru saja";
  if (diff < 60_000) return `${Math.round(diff / 1000)}s lalu`;
  if (diff < 3600_000) return `${Math.round(diff / 60_000)}m lalu`;
  if (diff < 86_400_000) return `${Math.round(diff / 3600_000)}j lalu`;
  return `${Math.round(diff / 86_400_000)}h lalu`;
}

function duration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}h ${h}j`;
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function statusBadge(status) {
  const map = {
    pending: ["warn", "Menunggu"],
    paid: ["ok", "Lunas"],
    expired: ["idle", "Kedaluwarsa"],
    cancelled: ["bad", "Dibatalkan"],
    delivered: ["ok", "Terkirim"],
    failed: ["bad", "Gagal"],
    valid: ["ok", "Valid"],
    invalid: ["bad", "Tidak valid"],
    unknown: ["idle", "Tidak diketahui"],
    online: ["ok", "Online"],
    offline: ["bad", "Offline"],
    degraded: ["warn", "Degraded"],
    ok: ["ok", "Normal"],
  };
  const [cls, label] = map[status] ?? ["idle", status || "-"];
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function truncate(value, len = 14) {
  const s = String(value ?? "");
  return s.length > len ? `${s.slice(0, len)}…` : s;
}

/** Copy that works without the async clipboard API (non-HTTPS origins). */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    ok("Disalin ke clipboard");
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const done = document.execCommand("copy");
    ta.remove();
    done ? ok("Disalin ke clipboard") : err("Gagal menyalin");
    return done;
  }
}

/** Wrap an async handler so a thrown error becomes a toast, not a dead button. */
function guard(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      err(e.message || String(e));
    }
  };
}

function withBusy(button, fn) {
  return async (...args) => {
    if (!button) return fn(...args);
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner"></span>`;
    try {
      return await fn(...args);
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  };
}

/* ------------------------------------------------------------------ shell */

const NAV = [
  { href: "/dashboard.html", label: "Dashboard" },
  { href: "/orders.html", label: "Order" },
  { href: "/session.html", label: "Login Session" },
  { href: "/config.html", label: "Konfigurasi" },
  { href: "/logs.html", label: "Log" },
];

/** Injects the shared top bar; pages only render their own content. */
function renderShell(active) {
  const header = document.querySelector("header.topbar");
  if (!header) return;
  header.innerHTML = `
    <span class="brand"><span class="dot unknown" id="shell-dot"></span>GoPay Gateway</span>
    <nav class="links">
      ${NAV.map((item) => `<a href="${item.href}" class="${item.href === active ? "active" : ""}">${item.label}</a>`).join("")}
    </nav>
    <span class="spacer"></span>
    <span class="mono" id="shell-user" style="color:var(--text-mute)"></span>
    <button class="btn ghost small" id="shell-logout">Logout</button>
  `;
  header.querySelector("#shell-logout").addEventListener("click", guard(async () => {
    await API.post("/api/logout");
    window.location.href = "/login.html";
  }));
}

function setShellState(online) {
  const dot = document.getElementById("shell-dot");
  if (dot) dot.className = `dot ${online === true ? "" : online === false ? "offline" : "unknown"}`;
}

async function loadMe() {
  const res = await API.get("/api/me");
  const el = document.getElementById("shell-user");
  if (el && res?.data) el.textContent = res.data.username;
  return res?.data;
}

function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}