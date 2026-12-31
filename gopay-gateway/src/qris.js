import QRCode from "qrcode";
import { parseQrisTlv } from "./util.js";
import { ValidationError } from "./errors.js";

/**
 * QRIS (EMVCo MPM) uses CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF,
 * no reflection, no final XOR.
 */
export function crc16ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(id, value) {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/**
 * Validate a static QRIS string and return its parsed structure.
 * Throws a ValidationError with a human-readable reason when unusable.
 */
export function inspectQris(input, { allowDynamic = false } = {}) {
  const raw = String(input ?? "").trim();
  if (!raw) throw new ValidationError("QRIS statis kosong");
  if (!raw.startsWith("000201")) {
    throw new ValidationError("QRIS statis harus diawali '000201' (Payload Format Indicator)");
  }

  let fields;
  try {
    fields = parseQrisTlv(raw);
  } catch (err) {
    throw new ValidationError(`QRIS statis tidak valid: ${err.message}`);
  }

  const map = new Map();
  for (const field of fields) {
    // Repeated tags are legal (e.g. 26-51 templates) but never for what we read.
    if (!map.has(field.id)) map.set(field.id, field.value);
  }

  const crcField = fields[fields.length - 1];
  if (!crcField || crcField.id !== "63" || crcField.value.length !== 4) {
    throw new ValidationError("QRIS statis tidak memiliki checksum CRC (tag 63) di akhir");
  }
  const body = raw.slice(0, raw.length - 4);
  const expected = crc16ccitt(body);
  if (crcField.value.toUpperCase() !== expected) {
    throw new ValidationError(
      `Checksum QRIS tidak cocok (ditemukan ${crcField.value}, seharusnya ${expected}). Salin ulang string QRIS dari GoBiz.`
    );
  }

  const pointOfInitiation = map.get("01");
  if (pointOfInitiation !== "11" && pointOfInitiation !== "12") {
    throw new ValidationError(`Tag 01 (point of initiation) tidak dikenal: ${pointOfInitiation}`);
  }
  if (!map.get("58")) {
    throw new ValidationError("QRIS statis tidak memiliki tag 58 (country code)");
  }
  if (map.has("54") && !allowDynamic) {
    throw new ValidationError(
      "QRIS yang diberikan sudah dinamis (memiliki tag 54). Gunakan QRIS statis dari GoBiz."
    );
  }

  return {
    raw,
    fields,
    merchantName: map.get("59") ?? null,
    merchantCity: map.get("60") ?? null,
    countryCode: map.get("58") ?? null,
    currency: map.get("53") ?? null,
    pointOfInitiation,
    crc: crcField.value,
  };
}

/**
 * Derive a dynamic QRIS for an exact amount.
 *
 * Rebuilding the TLV list (instead of string-splicing around tag 58) keeps the
 * payload valid for any field order and guarantees a correct checksum.
 */
export function buildDynamicQris(staticQris, amount) {
  const qris = Number(amount);
  if (!Number.isInteger(qris) || qris <= 0) {
    throw new ValidationError("amount harus bilangan bulat positif (Rupiah)");
  }
  // A dynamic payload is acceptable input here: the amount field is dropped and
  // re-inserted, so re-pricing an existing QRIS is safe and idempotent.
  const inspected = inspectQris(staticQris, { allowDynamic: true });

  const output = [];
  let insertedAmount = false;
  for (const field of inspected.fields) {
    if (field.id === "63") continue; // checksum is recomputed last
    if (field.id === "01") {
      output.push(tlv("01", "12")); // 12 = dynamic QR
      continue;
    }
    if (field.id === "54") continue; // drop stale amount if present
    // Tag 54 must sit between 53 (currency) and 55 (tip indicator).
    if (!insertedAmount && (field.id === "55" || field.id === "58")) {
      output.push(tlv("54", String(qris)));
      insertedAmount = true;
    }
    output.push(tlv(field.id, field.value));
  }
  if (!insertedAmount) output.push(tlv("54", String(qris)));

  const body = `${output.join("")}6304`;
  return `${body}${crc16ccitt(body)}`;
}

export async function renderQrisDataUrl(qrisCode, { width = 512 } = {}) {
  return QRCode.toDataURL(qrisCode, {
    errorCorrectionLevel: "M",
    margin: 2,
    width,
  });
}

export async function renderQrisBuffer(qrisCode, { width = 512 } = {}) {
  return QRCode.toBuffer(qrisCode, {
    type: "png",
    errorCorrectionLevel: "M",
    margin: 2,
    width,
  });
}