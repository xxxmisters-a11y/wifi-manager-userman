/* Login + first-run setup. No shell here: the user is not authenticated yet. */

const loginForm = document.getElementById("form-login");
const setupForm = document.getElementById("form-setup");

function showSetup() {
  document.getElementById("title").textContent = "Setup Awal";
  document.getElementById("subtitle").textContent =
    "Belum ada password admin. Buat kredensial pertama.";
  loginForm.classList.add("hidden");
  setupForm.classList.remove("hidden");
}

/** Probe the panel: only show setup when no admin password is stored yet. */
async function detectState() {
  const me = await API.get("/api/me", { silent: true, authRedirect: false });
  if (me?.success) {
    window.location.href = "/dashboard.html";
    return;
  }

  const res = await API.get("/api/setup/status", { silent: true, authRedirect: false });
  if (res?.data && res.data.configured === false) showSetup();
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-submit");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await API.post("/api/login", {
      username: document.getElementById("username").value,
      password: document.getElementById("password").value,
    });
    if (res.success) window.location.href = "/dashboard.html";
    else err(res.message || "Login gagal");
  } catch (e2) {
    err(e2.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Masuk";
  }
});

setupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const password = document.getElementById("setup_password").value;
  const confirm = document.getElementById("setup_confirm").value;
  if (password !== confirm) return err("Konfirmasi password tidak cocok");
  if (password.length < 8) return err("Password minimal 8 karakter");

  const btn = document.getElementById("btn-setup");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await API.post("/api/setup", {
      username: document.getElementById("setup_username").value.trim() || "admin",
      password,
    });
    ok(res.message || "Admin dibuat");
    setTimeout(() => {
      setupForm.classList.add("hidden");
      document.getElementById("title").textContent = "Masuk";
      document.getElementById("subtitle").textContent = "Panel administrasi gateway";
      loginForm.classList.remove("hidden");
      document.getElementById("username").value = document.getElementById("setup_username").value;
      document.getElementById("password").focus();
    }, 900);
  } catch (e2) {
    err(e2.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Buat Admin";
  }
});

detectState().catch(() => {});