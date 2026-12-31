renderShell("/config.html");
loadMe().catch(() => {});

async function loadConfig() {
  const res = await API.get("/api/config");
  const d = res.data;

  // QRIS
  const qrisHost = document.getElementById("qris-info");
  if (!d.qris) {
    qrisHost.innerHTML = `<div class="banner warn"><strong>QRIS statis belum diset.</strong> Order tidak bisa dibuat sebelum QRIS diisi.</div>`;
  } else if (d.qris.error) {
    qrisHost.innerHTML = `<div class="banner critical"><strong>QRIS tidak valid.</strong> ${escapeHtml(d.qris.error)}</div>`;
  } else {
    qrisHost.innerHTML = `
      <div class="table-wrap" style="border:none">
        <table><tbody>
          <tr><td style="color:var(--text-mute);width:170px">Merchant</td><td>${escapeHtml(d.qris.merchant || "–")}</td></tr>
          <tr><td style="color:var(--text-mute)">Kota</td><td>${escapeHtml(d.qris.city || "–")}</td></tr>
          <tr><td style="color:var(--text-mute)">Panjang payload</td><td>${formatNumber(d.qris.length)} karakter</td></tr>
          <tr><td style="color:var(--text-mute)">Sumber</td><td><span class="badge info plain">${d.qris.source === "panel" ? "database (panel)" : ".env"}</span></td></tr>
        </tbody></table>
      </div>`;
  }

  document.getElementById("api-key-masked").textContent = d.api_key_masked;
  document.getElementById("api-key-source").innerHTML =
    `<span class="badge info plain">${d.api_key_source === "panel" ? "database (panel)" : ".env"}</span>`;

  document.getElementById("tg-info").innerHTML = `
    <div class="table-wrap" style="border:none"><table><tbody>
      <tr><td style="color:var(--text-mute);width:170px">Status</td><td>${d.telegram.configured ? statusBadge("ok") : '<span class="badge idle">Belum diset</span>'}</td></tr>
      <tr><td style="color:var(--text-mute)">Token</td><td class="mono">${escapeHtml(d.telegram.token_masked || "–")}</td></tr>
      <tr><td style="color:var(--text-mute)">Chat ID</td><td class="mono">${escapeHtml(d.telegram.chat_id || "–")}</td></tr>
    </tbody></table></div>`;
  document.getElementById("tg_chat").value = d.telegram.chat_id || "";

  document.getElementById("wh-info").innerHTML = `
    <div class="table-wrap" style="border:none"><table><tbody>
      <tr><td style="color:var(--text-mute);width:170px">Signing secret</td>
          <td>${d.webhook_secret_configured ? statusBadge("ok") : '<span class="badge idle">Belum diset</span>'}</td></tr>
      <tr><td style="color:var(--text-mute)">Masa berlaku order</td><td>${Math.round(d.order.default_ttl_ms / 1000)} detik</td></tr>
      <tr><td style="color:var(--text-mute)">Rentang kode unik</td><td>+${d.order.unique_offset_min} s/d +${d.order.unique_offset_max}</td></tr>
      <tr><td style="color:var(--text-mute)">Interval polling</td><td>${d.poll_interval_ms / 1000} detik</td></tr>
    </tbody></table></div>`;
}

async function loadKeys() {
  const res = await API.get("/api/keys");
  const items = res.data ?? [];
  const host = document.getElementById("keys-host");
  if (items.length === 0) {
    host.innerHTML = `<div class="empty">Belum ada API key tambahan.</div>`;
    return;
  }
  host.innerHTML = `
    <div class="table-wrap"><table>
      <thead><tr><th>Label</th><th>Prefix</th><th>Scope</th><th>Dibuat</th><th>Terakhir dipakai</th><th class="actions">Aksi</th></tr></thead>
      <tbody>
        ${items.map((k) => `
          <tr>
            <td>${escapeHtml(k.label)}</td>
            <td class="mono">${escapeHtml(k.prefix)}…</td>
            <td>${k.scopes.map((s) => `<span class="badge info plain">${escapeHtml(s)}</span>`).join(" ")}</td>
            <td class="hint">${timeAgo(k.createdAt)}</td>
            <td class="hint">${k.lastUsedAt ? timeAgo(k.lastUsedAt) : "belum"}</td>
            <td class="actions">
              ${k.revokedAt
                ? '<span class="badge idle">Dicabut</span>'
                : k.id === "env"
                  ? '<span class="hint">dari .env</span>'
                  : `<button class="btn danger small" data-revoke="${escapeHtml(k.id)}">Cabut</button>`}
            </td>
          </tr>`).join("")}
      </tbody>
    </table></div>`;
}

async function loadAudit() {
  const res = await API.get("/api/audit?limit=40");
  const items = res.data ?? [];
  const host = document.getElementById("audit-host");
  if (items.length === 0) {
    host.innerHTML = `<div class="empty">Belum ada aktivitas.</div>`;
    return;
  }
  host.innerHTML = `
    <div class="table-wrap"><table>
      <thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Detail</th><th>IP</th></tr></thead>
      <tbody>
        ${items.map((a) => `
          <tr>
            <td class="hint">${formatTime(a.createdAt)}</td>
            <td>${escapeHtml(a.actor)}</td>
            <td><span class="badge info plain">${escapeHtml(a.action)}</span></td>
            <td class="mono">${a.detail ? escapeHtml(JSON.stringify(a.detail)) : "–"}</td>
            <td class="hint">${escapeHtml(a.ip || "–")}</td>
          </tr>`).join("")}
      </tbody>
    </table></div>`;
}

/* ----------------------------------------------------------------- forms */

document.getElementById("form-qris").addEventListener("submit", async (e) => {
  e.preventDefault();
  const value = document.getElementById("qris").value.trim();
  if (!value) return err("Isi QRIS string terlebih dahulu");
  const btn = document.getElementById("btn-qris");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await API.post("/api/config/qris", { qris: value });
    ok(res.message || "QRIS tersimpan");
    document.getElementById("form-qris").reset();
    await loadConfig();
  } catch (e2) {
    err(e2.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan QRIS";
  }
});

document.getElementById("form-apikey").addEventListener("submit", async (e) => {
  e.preventDefault();
  const value = document.getElementById("api_key").value.trim();
  if (value.length < 32) return err("API key minimal 32 karakter");
  if (!confirm("Ganti API key sekarang? Semua klien harus langsung diperbarui.")) return;
  const btn = document.getElementById("btn-apikey");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await API.post("/api/config/api-key", { api_key: value });
    ok(res.message || "API key diganti");
    document.getElementById("form-apikey").reset();
    await loadConfig();
  } catch (e2) {
    err(e2.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Ganti API Key";
  }
});

document.getElementById("form-telegram").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = {};
  const token = document.getElementById("tg_token").value.trim();
  const chat = document.getElementById("tg_chat").value.trim();
  if (token) body.bot_token = token;
  if (chat) body.chat_id = chat;
  if (!token && !chat) return err("Tidak ada perubahan");
  try {
    const res = await API.post("/api/config/telegram", body);
    ok(res.message || "Tersimpan");
    document.getElementById("tg_token").value = "";
    await loadConfig();
  } catch (e2) {
    err(e2.message);
  }
});

document.getElementById("btn-tg-test").addEventListener("click", withBusy(
  document.getElementById("btn-tg-test"),
  async () => {
    const res = await API.post("/api/telegram/test");
    ok(res.message || "Pesan uji terkirim");
  }
));

document.getElementById("form-webhook").addEventListener("submit", async (e) => {
  e.preventDefault();
  const secret = document.getElementById("webhook_secret").value.trim();
  if (!confirm(secret ? "Simpan signing secret baru?" : "Hapus signing secret?")) return;
  try {
    const res = await API.post("/api/config/webhook-secret", { secret });
    ok(res.message || "Tersimpan");
    document.getElementById("form-webhook").reset();
    await loadConfig();
  } catch (e2) {
    err(e2.message);
  }
});

document.getElementById("form-password").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = {
    current_password: document.getElementById("current_password").value,
    new_password: document.getElementById("new_password").value,
    confirm_password: document.getElementById("confirm_password").value,
  };
  if (body.new_password !== body.confirm_password) return err("Konfirmasi password tidak cocok");
  try {
    const res = await API.post("/api/change-password", body);
    ok(res.message || "Password diganti");
    setTimeout(() => (window.location.href = "/login.html"), 1600);
  } catch (e2) {
    err(e2.message);
  }
});

document.getElementById("btn-new-key").addEventListener("click", guard(async () => {
  const label = prompt("Label untuk API key ini (mis. 'backend-toko'):");
  if (!label) return;
  const scopes = confirm("Beri scope admin juga? (tekan Cancel untuk read+write saja)")
    ? ["read", "write", "admin"]
    : ["read", "write"];
  const res = await API.post("/api/keys", { label, scopes });
  const key = res.data.key;
  document.getElementById("keys-host").insertAdjacentHTML(
    "afterbegin",
    `<div class="banner info">
       <strong>API key baru (hanya tampil sekali):</strong><br/>
       <code class="inline" id="new-key-value">${escapeHtml(key)}</code>
       <div class="row" style="margin-top:8px"><button class="btn ghost small" id="copy-new-key">Salin</button></div>
     </div>`
  );
  document.getElementById("copy-new-key").addEventListener("click", () => copyText(key));
  await loadKeys();
}));

document.getElementById("keys-host").addEventListener("click", guard(async (e) => {
  const btn = e.target.closest("[data-revoke]");
  if (!btn) return;
  if (!confirm("Cabut API key ini? Klien yang memakainya langsung ditolak.")) return;
  await API.del(`/api/keys/${encodeURIComponent(btn.dataset.revoke)}`);
  ok("Key dicabut");
  await loadKeys();
}));

document.getElementById("btn-audit").addEventListener("click", withBusy(
  document.getElementById("btn-audit"), loadAudit
));

loadConfig().catch((e) => err(e.message));
loadKeys().catch((e) => err(e.message));
loadAudit().catch((e) => err(e.message));