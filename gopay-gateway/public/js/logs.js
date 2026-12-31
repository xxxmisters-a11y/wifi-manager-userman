renderShell("/logs.html");
loadMe().catch(() => {});

let autoTimer = null;

function fileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function loadFiles() {
  const res = await API.get("/api/logs/files");
  const select = document.getElementById("file");
  const current = select.value;
  const files = res.data ?? [];

  if (files.length === 0) {
    select.innerHTML = `<option value="">(belum ada file log)</option>`;
    return;
  }

  const preferred = ["app-" + new Date().toISOString().slice(0, 10) + ".log", "out.log", "error.log"];
  select.innerHTML = files
    .map((f) => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.name)} · ${fileSize(f.size)}</option>`)
    .join("");

  const target = current || preferred.find((p) => files.some((f) => f.name === p)) || files[0].name;
  select.value = target;
}

/** Colourises log levels without trusting the content as HTML. */
function paint(text) {
  return escapeHtml(text)
    .replace(/^(\S+ )ERROR/gm, '<span class="lvl-error">$1ERROR</span>')
    .replace(/^(\S+ )WARN /gm, '<span class="lvl-warn">$1WARN </span>');
}

async function loadLog() {
  const file = document.getElementById("file").value;
  const host = document.getElementById("content");
  if (!file) {
    host.textContent = "(belum ada file log)";
    return;
  }

  const res = await API.get(`/api/logs?file=${encodeURIComponent(file)}`);
  const d = res.data;
  const meta = document.getElementById("log-meta");

  if (!d.exists) {
    host.textContent = "(file belum ada)";
    meta.textContent = "";
    return;
  }

  let text = d.content;
  if (document.getElementById("errors-only").checked) {
    text = text
      .split("\n")
      .filter((line) => /\b(ERROR|WARN)\b/.test(line))
      .join("\n");
    if (!text) text = "(tidak ada baris ERROR/WARN)";
  }

  host.innerHTML = paint(d.truncated ? `… (hanya ${fileSize(256 * 1024)} terakhir)\n\n${text}` : text);
  meta.textContent = `${d.file} · ${fileSize(d.size)} · diperbarui ${formatTime(new Date(d.mtime).getTime())}`;
  host.scrollTop = host.scrollHeight;
}

async function loadAlerts() {
  const res = await API.get("/api/alerts");
  const { open, recent } = res.data;
  const host = document.getElementById("alerts-host");

  const openHtml = open.length === 0
    ? `<div class="empty">Tidak ada alert terbuka.</div>`
    : open.map((a) => `
        <div class="banner ${a.level === "critical" ? "critical" : "warn"}">
          <strong>${escapeHtml(a.message)}</strong>
          <div class="hint" style="margin-top:4px">
            ${escapeHtml(a.kind)} · sejak ${timeAgo(a.createdAt)}
          </div>
        </div>`).join("");

  const recentHtml = recent.length === 0
    ? ""
    : `<div class="table-wrap" style="margin-top:12px"><table>
        <thead><tr><th>Waktu</th><th>Level</th><th>Jenis</th><th>Pesan</th><th>Status</th></tr></thead>
        <tbody>
          ${recent.map((a) => `
            <tr>
              <td class="hint">${formatTime(a.createdAt)}</td>
              <td>${a.level === "critical" ? '<span class="badge bad plain">critical</span>' : '<span class="badge warn plain">warn</span>'}</td>
              <td class="mono">${escapeHtml(a.kind)}</td>
              <td>${escapeHtml(a.message)}</td>
              <td>${a.resolvedAt ? '<span class="badge ok plain">selesai</span>' : '<span class="badge warn plain">terbuka</span>'}</td>
            </tr>`).join("")}
        </tbody>
      </table></div>`;

  host.innerHTML = openHtml + recentHtml;
}

document.getElementById("btn-load").addEventListener("click", withBusy(
  document.getElementById("btn-load"), loadLog
));
document.getElementById("file").addEventListener("change", () => loadLog().catch((e) => err(e.message)));
document.getElementById("errors-only").addEventListener("change", () => loadLog().catch((e) => err(e.message)));
document.getElementById("btn-alerts").addEventListener("click", withBusy(
  document.getElementById("btn-alerts"), loadAlerts
));

document.getElementById("autorefresh").addEventListener("change", (e) => {
  clearInterval(autoTimer);
  if (e.target.checked) {
    autoTimer = setInterval(() => loadLog().catch(() => {}), 5000);
  }
});

(async () => {
  try {
    await loadFiles();
    await loadLog();
    await loadAlerts();
  } catch (e) {
    err(e.message);
  }
})();