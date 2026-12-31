/**
 * Interactive one-time GoPay login (phone + OTP).
 * Run with: npm run login
 *
 * Writes the token to .gobiz-cache.json. A running gateway picks it up on its
 * next poll without a restart.
 */
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { GoPayMerchant } from "gobiz-pay";
import "./src/config.js";
import { withTimeout } from "./src/util.js";

const rl = readline.createInterface({ input: stdin, output: stdout });

function normalizePhone(input) {
  return String(input).replace(/[\s-]/g, "").replace(/^0/, "").replace(/^\+?62/, "");
}

try {
  const phoneRaw = await rl.question("Nomor HP GoPay Merchant (contoh 85123456789): ");
  const phone = normalizePhone(phoneRaw);
  if (!/^[0-9]{8,15}$/.test(phone)) {
    console.error("Nomor tidak valid: harus 8-15 digit tanpa 0 di depan.");
    process.exit(1);
  }

  const merchant = new GoPayMerchant();
  console.log("Mengirim OTP…");
  await withTimeout(merchant.requestPhoneOtp(phone, "62"), 30_000, "requestPhoneOtp");
  console.log("OTP terkirim. Cek SMS/WhatsApp.");

  const otp = (await rl.question("Kode OTP: ")).trim();
  if (!/^[0-9]{4,8}$/.test(otp)) {
    console.error("Kode OTP tidak valid.");
    process.exit(1);
  }

  await withTimeout(merchant.loginWithPhone(otp), 30_000, "loginWithPhone");
  console.log("\nLogin berhasil. Session tersimpan di .gobiz-cache.json");
  console.log("Gateway akan memakai token baru otomatis pada poll berikutnya.");
  process.exitCode = 0;
} catch (err) {
  console.error(`\nLogin gagal: ${err.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
}