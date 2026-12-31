/**
 * Reset the admin password without needing the old one.
 *
 * Use when the password is lost. The new hash is written to the settings table,
 * which takes precedence over ADMIN_PASSWORD_HASH in .env, and every existing
 * admin session is revoked. Run with:
 *
 *   node reset-admin.js                # prompt
 *   node reset-admin.js --generate     # print a random strong password
 *   node reset-admin.js --password "x" --user admin
 */
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { parseArgs } from "node:util";
import { config } from "./src/config.js";
import { getDb, sessions } from "./src/db.js";
import { hashPassword } from "./src/adminauth.js";
import { KEYS, set, get } from "./src/runtime.js";

const { values } = parseArgs({
  options: {
    generate: { type: "boolean", default: false },
    password: { type: "string" },
    user: { type: "string" },
    yes: { type: "boolean", short: "y", default: false },
  },
});

/** Avoids characters that are painful to type or paste in a terminal. */
function generatePassword(length = 20) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function describeSource() {
  if (get(KEYS.adminPasswordHash)) return `database (${config.dbPath})`;
  if (process.env.ADMIN_PASSWORD_HASH) return ".env (ADMIN_PASSWORD_HASH)";
  return "belum diset";
}

async function main() {
  getDb(); // applies migrations before the first write

  const username = values.user
    ? String(values.user).trim()
    : get(KEYS.adminUsername) || process.env.ADMIN_USERNAME || "admin";

  console.log("=== Reset Password Admin ===");
  console.log(`Database     : ${config.dbPath}`);
  console.log(`Password kini: ${describeSource()}`);
  console.log(`Username     : ${username}`);
  console.log("");

  let password = values.password;
  let generated = false;

  if (!password && values.generate) {
    password = generatePassword();
    generated = true;
  }

  if (!password) {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    try {
      password = await rl.question("Password baru (min 8 karakter, kosongkan untuk dibuatkan otomatis): ");
      if (!password) {
        password = generatePassword();
        generated = true;
      }
      const confirm = generated ? password : await rl.question("Ulangi password baru: ");
      if (confirm !== password) {
        console.error("Password tidak cocok. Dibatalkan.");
        process.exitCode = 1;
        return;
      }
    } finally {
      rl.close();
    }
  }

  if (!password || password.length < 8) {
    console.error("Password minimal 8 karakter. Dibatalkan.");
    process.exitCode = 1;
    return;
  }

  if (!values.yes) {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    const answer = await rl.question(
      `Ganti password admin menjadi yang baru dan cabut semua sesi aktif? [y/N] `
    );
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Dibatalkan.");
      return;
    }
  }

  set(KEYS.adminUsername, username);
  set(KEYS.adminPasswordHash, hashPassword(password));
  const revoked = sessions.deleteAllFor(username);

  console.log("");
  console.log("Password admin berhasil diganti.");
  if (revoked > 0) console.log(`Sesi aktif yang dicabut: ${revoked}`);
  if (generated) {
    console.log("");
    console.log("  Username : " + username);
    console.log("  Password : " + password);
    console.log("");
    console.log("Simpan sekarang — password ini tidak ditampilkan lagi.");
  }
  console.log("");
  console.log("Buka panel admin dan login, lalu segera ganti password dari halaman Konfigurasi.");
}

main().catch((err) => {
  console.error(`Gagal: ${err.message}`);
  process.exitCode = 1;
});