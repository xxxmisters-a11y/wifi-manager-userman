renderShell("/session.html");
loadMe().catch(() => {});

async function loadStatus() {
  const res = await API.get("/api/status");
  const data = res.data;

  const invalid = data.session.token_status === "invalid";
  document.getElementById("banners").innerHTML = invalid
    ? `<div class="banner critical"><strong>Session tidak valid.</strong> ${escapeHtml(data.session.reason || "Token ditolak GoPay.")} Login ulang lewat form di bawah.</div>`
    : !data.gateway.online
      ? `<div class="banner critical"><strong>Gateway tidak merespons.</strong> Cek proses gateway sebelum login ulang.</div>`
      : `<div class="banner info">Session aktif. Pembayaran sedang dipantau otomatis.</div>`;

  document.getElementById("s-token").innerHTML = statusBadge(data.session.token_status);
  document.getElementById("s-checked").innerHTML = data.session.checked_at
    ? `<span class="hint">${timeAgo(new Date(data.session.checked_at).getTime())}</span>`
    : "–";

  document.getElementById("s-cache").innerHTML = data.cache.exists
    ? `<span class="hint">diperbarui ${timeAgo(new Date(data.cache.mtime).getTime())}</span>`
    : `<span class="badge bad">Tidak ada</span>`;

  const poller = data.gateway.poller ?? {};
  document.getElementById("s-poller").innerHTML = poller.running
    ? `${statusBadge("online")} <span class="hint">poll terakhir ${timeAgo(poller.lastPollAt)}</span>`
    : statusBadge("offline");

  setShellState(data.gateway.online);

  const otp = await API.get("/api/otp/pending").catch(() => null);
  document.getElementById("s-otp").innerHTML = otp?.data
    ? `<span class="badge warn">Tertunda</span> <span class="hint">${escapeHtml(otp.data.phone)} · ${otp.data.age_seconds}s lalu</span>`
    : '<span class="hint">tidak ada</span>';
}

document.getElementById("form-request").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-otp");
  const phone = document.getElementById("phone").value.trim();
  btn.disabled = true;
  const label = btn.textContent;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await API.post("/api/otp/request", { phone });
    ok(res.message || "OTP terkirim");
    document.getElementById("otp").focus();
    loadStatus().catch(() => {});
  } catch (e2) {
    err(e2.message);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

document.getElementById("form-verify").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-verify");
  const otp = document.getElementById("otp").value.trim();
  btn.disabled = true;
  const label = btn.textContent;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await API.post("/api/otp/verify", { otp });
    ok(res.message || "Login berhasil");
    document.getElementById("form-verify").reset();
    setTimeout(() => loadStatus().catch(() => {}), 1500);
  } catch (e2) {
    err(e2.message);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

document.getElementById("btn-check").addEventListener("click", withBusy(
  document.getElementById("btn-check"), loadStatus
));

loadStatus().catch((e) => err(e.message));
setInterval(() => loadStatus().catch(() => {}), 20_000);