// Tanpa 0/O/1/I/L agar tidak ambigu saat dibaca
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateVoucherCode(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}