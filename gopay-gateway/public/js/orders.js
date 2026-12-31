renderShell("/orders.html");
loadMe().catch(() => {});

const LIMIT = 20;
let offset = 0;
let total = 0;

function queryString() {
  const params = new URLSearchParams({
    limit: String(LIMIT),
    offset: String(offset),
    status: document.getElementById("status").value,
  });
  const q = document.getElementById("q").value.trim();
  if (q) params.set("q", q);
  return params.toString();
}

async function loadOrders() {
  const res = await API.get(`/api/orders?${queryString()}`);
  const data = res.data;
  total = data.total;
  const host = document.getElementById("orders-host");

  if (data.items.length === 0) {
    host.innerHTML = `<div class="empty">Tidak ada order pada filter ini.</div>`;
  } else {
    host.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Order</th><th>Ref</th><th class="num">Nominal</th><th>Status</th>
            <th>Dibuat</th><th>Kedaluwarsa</th><th class="actions">Aksi</th>
          </tr></thead>
          <tbody>
            ${data.items.map((o) => `
              <tr>
                <td class="mono">${escapeHtml(truncate(o.id, 20))}</td>
                <td>${o.ref ? escapeHtml(truncate(o.ref, 16)) : '<span class="hint">–</span>'}</td>
                <td class="num">${formatRupiah(o.amount)}</td>
                <td>${statusBadge(o.status)}</td>
                <td class="hint">${timeAgo(o.created_at)}</td>
                <td class="hint">${o.status === "pending" ? timeAgo(o.expires_at) : "–"}</td>
                <td class="actions">
                  <button class="btn ghost small" data-view="${escapeHtml(o.id)}">Detail</button>
                  ${o.status === "pending"
                    ? `<button class="btn danger small" data-cancel="${escapeHtml(o.id)}">Batalkan</button>`
                    : ""}
                </td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  }

  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + LIMIT, total);
  document.getElementById("page-info").textContent = `${from}–${to} dari ${total}`;
  document.getElementById("prev").disabled = offset === 0;
  document.getElementById("next").disabled = offset + LIMIT >= total;
}

async function loadPayments() {
  const res = await API.get("/api/payments?limit=10");
  const host = document.getElementById("payments-host");
  const items = res.data.items ?? [];
  const unmatched = res.data.unmatched ?? [];

  let html = "";
  if (unmatched.length > 0) {
    html += `<div class="banner warn"><strong>${unmatched.length} pembayaran tanpa order.</strong> Dana masuk tanpa order yang cocok — cocokkan manual.</div>`;
  }
  if (items.length === 0) {
    host.innerHTML = html + `<div class="empty">Belum ada pembayaran terdeteksi.</div>`;
    return;
  }
  html += `
    <div class="table-wrap">
      <table>
        <thead><tr><th>TxID</th><th class="num">Nominal</th><th>Order</th><th>Waktu</th><th>Cara cocok</th></tr></thead>
        <tbody>
          ${items.map((p) => `
            <tr>
              <td class="mono">${escapeHtml(truncate(p.txId, 22))}</td>
              <td class="num">${formatRupiah(p.amount)}</td>
              <td class="mono">${p.orderId ? escapeHtml(truncate(p.orderRef || p.orderId, 18)) : '<span class="badge bad">Tanpa order</span>'}</td>
              <td class="hint">${timeAgo(p.occurredAt)}</td>
              <td><span class="badge ${p.matchKind === "unmatched" ? "bad" : "info"} plain">${escapeHtml(p.matchKind)}</span></td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>`;
  host.innerHTML = html;
}

const showDetail = guard(async (id) => {
  const res = await API.get(`/api/orders/${encodeURIComponent(id)}`);
  const o = res.data;
  document.getElementById("modal-host").innerHTML = `
    <div class="modal-backdrop" id="backdrop">
      <div class="modal">
        <div class="row">
          <h2>Detail Order</h2>
          <span class="spacer"></span>
          <button class="btn ghost small" id="modal-close">Tutup</button>
        </div>
        <div class="grid cols-2" style="margin-top:6px">
          <div>
            <table>
              <tbody>
                <tr><td style="color:var(--text-mute)">ID</td><td class="mono">${escapeHtml(o.id)}</td></tr>
                <tr><td style="color:var(--text-mute)">Ref</td><td>${o.ref ? escapeHtml(o.ref) : "–"}</td></tr>
                <tr><td style="color:var(--text-mute)">Status</td><td>${statusBadge(o.status)}</td></tr>
                <tr><td style="color:var(--text-mute)">Nominal dasar</td><td>${formatRupiah(o.baseAmount)}</td></tr>
                <tr><td style="color:var(--text-mute)">Nominal bayar</td><td><strong>${formatRupiah(o.amount)}</strong></td></tr>
                <tr><td style="color:var(--text-mute)">Kode unik</td><td>+${o.uniqueOffset}</td></tr>
                <tr><td style="color:var(--text-mute)">Dibuat</td><td class="hint">${formatTime(o.createdAt)}</td></tr>
                <tr><td style="color:var(--text-mute)">Kedaluwarsa</td><td class="hint">${formatTime(o.expiresAt)}</td></tr>
                <tr><td style="color:var(--text-mute)">Dibayar</td><td class="hint">${o.paidAt ? formatTime(o.paidAt) : "–"}</td></tr>
                <tr><td style="color:var(--text-mute)">TxID</td><td class="mono">${o.paidTxId ? escapeHtml(o.paidTxId) : "–"}</td></tr>
              </tbody>
            </table>
            <label class="field">QRIS string</label>
            <div class="mono" style="word-break:break-all;background:var(--bg-soft);padding:9px;border-radius:8px;border:1px solid var(--border-soft)">
              ${escapeHtml(o.qrisCode)}
            </div>
            <button class="btn ghost small" id="copy-qris" style="margin-top:8px">Salin QRIS</button>
          </div>
          <div style="display:flex;justify-content:center;align-items:flex-start">
            <div class="qr-box">
              <img src="${o.qris_image}" alt="QRIS ${formatRupiah(o.amount)}" />
              <div class="qr-meta">
                <strong>${formatRupiah(o.amount)}</strong><br/>
                ${escapeHtml(o.ref || o.id)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>`;

  const close = () => (document.getElementById("modal-host").innerHTML = "");
  document.getElementById("modal-close").addEventListener("click", close);
  document.getElementById("backdrop").addEventListener("click", (e) => {
    if (e.target.id === "backdrop") close();
  });
  document.addEventListener("keydown", function onEsc(e) {
    if (e.key === "Escape") {
      close();
      document.removeEventListener("keydown", onEsc);
    }
  });
  document.getElementById("copy-qris").addEventListener("click", () => copyText(o.qrisCode));
});

const cancelOrder = guard(async (id) => {
  if (!confirm("Batalkan order ini? Nominal akan dilepas untuk order baru.")) return;
  const res = await API.post(`/api/orders/${encodeURIComponent(id)}/cancel`);
  ok(res.message || "Order dibatalkan");
  await loadOrders();
});

document.getElementById("orders-host").addEventListener("click", (e) => {
  const view = e.target.closest("[data-view]");
  if (view) return showDetail(view.dataset.view).catch((er) => err(er.message));
  const cancel = e.target.closest("[data-cancel]");
  if (cancel) return cancelOrder(cancel.dataset.cancel).catch((er) => err(er.message));
});

document.getElementById("status").addEventListener("change", () => {
  offset = 0;
  loadOrders().catch((e) => err(e.message));
});
document.getElementById("q").addEventListener("input", debounce(() => {
  offset = 0;
  loadOrders().catch((e) => err(e.message));
}, 350));
document.getElementById("prev").addEventListener("click", () => {
  offset = Math.max(0, offset - LIMIT);
  loadOrders().catch((e) => err(e.message));
});
document.getElementById("next").addEventListener("click", () => {
  offset += LIMIT;
  loadOrders().catch((e) => err(e.message));
});
document.getElementById("btn-reload").addEventListener("click", withBusy(
  document.getElementById("btn-reload"),
  () => Promise.all([loadOrders(), loadPayments()])
));

loadOrders().catch((e) => err(e.message));
loadPayments().catch((e) => err(e.message));

// Deep link from the dashboard: ?id=... opens that order directly.
const deepLink = new URLSearchParams(window.location.search).get("id");
if (deepLink) showDetail(deepLink).catch((e) => err(e.message));

setInterval(() => {
  loadOrders().catch(() => {});
  loadPayments().catch(() => {});
}, 15_000);