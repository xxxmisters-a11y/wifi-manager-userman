renderShell("/dashboard.html");
loadMe().catch(() => {});

let timer = null;

function renderBanners(data) {
  const host = document.getElementById("banners");
  const items = [];

  if (!data.gateway.online) {
    items.push(`<div class="banner critical"><strong>Gateway tidak merespons.</strong> Proses gateway mati atau port berubah. Coba Restart Gateway, lalu periksa log.</div>`);
  } else if (data.session.token_status === "invalid") {
    items.push(`<div class="banner critical"><strong>Session GoPay tidak valid.</strong> Pembayaran tidak akan terdeteksi sampai login ulang. <a href="/session.html">Login OTP sekarang →</a></div>`);
  }

  for (const alert of data.alerts ?? []) {
    if (alert.kind === "session_invalid") continue;
    const cls = alert.level === "critical" ? "critical" : "warn";
    items.push(`<div class="banner ${cls}">${escapeHtml(alert.message)}</div>`);
  }

  if (data.orders?.unmatchedPayments > 0) {
    items.push(`<div class="banner warn"><strong>${data.orders.unmatchedPayments} pembayaran tanpa order.</strong> Dana masuk tetapi tidak ada order yang cocok — periksa manual di <a href="/orders.html">Order</a>.</div>`);
  }

  host.innerHTML = items.join("");
}

function renderStats(data) {
  const o = data.orders ?? {};
  document.getElementById("s-orders").textContent = formatNumber(o.today?.orders ?? 0);
  document.getElementById("s-orders-hint").textContent = `${formatNumber(o.total ?? 0)} total sepanjang waktu`;

  document.getElementById("s-today").textContent = formatRupiah(o.today?.paid_total ?? 0);
  document.getElementById("s-today-hint").textContent = `${formatNumber(o.today?.paid_count ?? 0)} transaksi lunas`;

  document.getElementById("s-pending").textContent = formatNumber(o.pending ?? 0);
  document.getElementById("s-pending-hint").textContent = `${formatRupiah(o.pendingTotal ?? 0)} menunggu`;

  document.getElementById("s-paid").textContent = formatRupiah(o.paidTotal ?? 0);
  document.getElementById("s-paid-hint").textContent = `${formatNumber(o.paid ?? 0)} order lunas`;
}

function renderService(data) {
  const gw = data.gateway;
  document.getElementById("gw-status").innerHTML = gw.online
    ? `${statusBadge(gw.status)} <span class="hint">up ${duration(gw.uptime_seconds)}</span>`
    : statusBadge("offline");

  document.getElementById("sess-status").innerHTML = statusBadge(data.session.token_status);

  const poller = gw.poller ?? {};
  document.getElementById("poll-status").innerHTML = poller.running
    ? `${statusBadge("online")} <span class="hint">${formatNumber(poller.polls ?? 0)} poll, ${formatNumber(poller.failures ?? 0)} gagal</span>`
    : statusBadge("offline");

  document.getElementById("poll-last").innerHTML = poller.lastSuccessAt
    ? `<span class="hint">${timeAgo(poller.lastSuccessAt)}</span>`
    : '<span class="hint">belum pernah</span>';

  document.getElementById("tg-status").innerHTML = data.telegram
    ? statusBadge("ok")
    : `<span class="badge idle">Belum diset</span>`;

  document.getElementById("cache-status").innerHTML = data.cache.exists
    ? `<span class="hint">${timeAgo(new Date(data.cache.mtime).getTime())}</span>`
    : `<span class="badge bad">Hilang</span>`;

  setShellState(gw.online);
}

function renderWebhooks(data) {
  const wh = data.webhooks ?? {};
  document.getElementById("wh-pending").textContent = formatNumber(wh.pending ?? 0);
  document.getElementById("wh-delivered").textContent = formatNumber(wh.delivered ?? 0);
  document.getElementById("wh-failed").textContent = formatNumber(wh.failed ?? 0);

  const host = document.getElementById("wh-unmatched");
  const n = data.orders?.unmatchedPayments ?? 0;
  host.innerHTML = n > 0
    ? `<span class="badge warn">${n} pembayaran tidak tercocokkan</span>`
    : `<span class="badge ok plain">Semua pembayaran tercocokkan</span>`;
}

async function loadRecent() {
  const res = await API.get("/api/orders?limit=8");
  const host = document.getElementById("recent");
  const items = res?.data?.items ?? [];
  if (items.length === 0) {
    host.innerHTML = `<div class="empty">Belum ada order. Buat lewat <code class="inline">POST /v1/orders</code>.</div>`;
    return;
  }
  host.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr>
          <th>Order</th><th>Ref</th><th class="num">Nominal</th><th>Status</th><th>Dibuat</th><th>Dibayar</th>
        </tr></thead>
        <tbody>
          ${items.map((o) => `
            <tr>
              <td class="mono"><a href="/orders.html?id=${encodeURIComponent(o.id)}">${escapeHtml(truncate(o.id, 18))}</a></td>
              <td>${o.ref ? escapeHtml(truncate(o.ref, 18)) : '<span class="hint">–</span>'}</td>
              <td class="num">${formatRupiah(o.amount)}</td>
              <td>${statusBadge(o.status)}</td>
              <td class="hint">${timeAgo(o.created_at)}</td>
              <td class="hint">${o.paid_at ? timeAgo(o.paid_at) : "–"}</td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
}

const loadStatus = guard(async () => {
  const res = await API.get("/api/status");
  if (!res?.success) throw new Error(res?.message || "Gagal memuat status");
  const data = res.data;
  renderBanners(data);
  renderStats(data);
  renderService(data);
  renderWebhooks(data);
  document.getElementById("last-update").textContent =
    `Diperbarui ${new Date().toLocaleTimeString("id-ID")} · auto-refresh 10s`;
});

document.getElementById("btn-refresh").addEventListener("click", withBusy(
  document.getElementById("btn-refresh"), loadStatus
));

document.getElementById("btn-restart").addEventListener("click", guard(async () => {
  if (!confirm("Restart proses gateway sekarang? Koneksi aktif akan terputus sebentar.")) return;
  const btn = document.getElementById("btn-restart");
  btn.disabled = true;
  try {
    const res = await API.post("/api/restart");
    ok(res.message || "Gateway di-restart");
    setTimeout(loadStatus, 3500);
  } finally {
    btn.disabled = false;
  }
}));

loadStatus();
loadRecent().catch((e) => err(e.message));
timer = setInterval(() => {
  loadStatus();
}, 10_000);
setInterval(() => loadRecent().catch(() => {}), 30_000);
window.addEventListener("beforeunload", () => clearInterval(timer));