/**
 * Generate a scrypt hash for the admin password.
 * Run with: npm run hash-password
 *
 * The result can be pasted into .env as ADMIN_PASSWORD_HASH, or you can skip
 * this and use the first-run setup form in the admin panel.
 */
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { hashPassword } from "./src/adminauth.js";

const rl = readline.createInterface({ input: stdin, output: stdout });

try {
  const password = await rl.question("Password admin baru (min 8 karakter): ");
  if (password.length < 8) {
    console.error("Password minimal 8 karakter.");
    process.exit(1);
  }
  const confirm = await rl.question("Ulangi password: ");
  if (password !== confirm) {
    console.error("Password tidak cocok.");
    process.exit(1);
  }

  console.log("\nTambahkan baris berikut ke .env:\n");
  console.log(`ADMIN_PASSWORD_HASH=${hashPassword(password)}\n`);
} finally {
  rl.close();
}