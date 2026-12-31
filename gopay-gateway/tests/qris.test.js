import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildDynamicQris, crc16ccitt, inspectQris } from "../src/qris.js";
import { ValidationError } from "../src/errors.js";

/** Real GoBiz payload used as the canonical fixture (already dynamic). */
const DYNAMIC_SAMPLE =
  "00020101021226610014COM.GO-JEK.WWW01189360091439268600600210G9268600600303UMI51440014ID.CO.QRIS.WWW0215ID10266190596310303UMI520489995303360540410005802ID5914DEFFUL RICHARD6007BANDUNG61054021862070703A0163049E96";

/** Same merchant, but a static payload (tag 01 = 11, no amount). */
function staticSample() {
  const body = DYNAMIC_SAMPLE.replace("010212", "010211").replace("54041000", "").slice(0, -4);
  return body + crc16ccitt(body);
}

describe("CRC-16/CCITT", () => {
  test("matches the checksum embedded in a real GoBiz payload", () => {
    assert.equal(crc16ccitt(DYNAMIC_SAMPLE.slice(0, -4)), "9E96");
  });

  test("is stable for empty input", () => {
    assert.equal(crc16ccitt(""), "FFFF");
  });
});

describe("inspectQris", () => {
  test("parses merchant identity from a static payload", () => {
    const info = inspectQris(staticSample());
    assert.equal(info.merchantName, "DEFFUL RICHARD");
    assert.equal(info.merchantCity, "BANDUNG");
    assert.equal(info.countryCode, "ID");
    assert.equal(info.pointOfInitiation, "11");
  });

  test("rejects a payload without the 000201 prefix", () => {
    assert.throws(() => inspectQris("010211something"), ValidationError);
  });

  test("rejects a payload with a corrupted checksum", () => {
    const bad = staticSample().slice(0, -4) + "0000";
    assert.throws(() => inspectQris(bad), /Checksum QRIS tidak cocok/);
  });

  test("rejects an already-dynamic payload by default", () => {
    assert.throws(() => inspectQris(DYNAMIC_SAMPLE), /sudah dinamis/);
  });

  test("accepts a dynamic payload when explicitly allowed", () => {
    const info = inspectQris(DYNAMIC_SAMPLE, { allowDynamic: true });
    assert.equal(info.merchantName, "DEFFUL RICHARD");
  });

  test("rejects a truncated payload", () => {
    assert.throws(() => inspectQris(staticSample().slice(0, 40)), ValidationError);
  });
});

describe("buildDynamicQris", () => {
  test("inserts the amount and produces a valid checksum", () => {
    const out = buildDynamicQris(staticSample(), 1234);
    assert.equal(crc16ccitt(out.slice(0, -4)), out.slice(-4));
    assert.match(out, /54041234/);
    assert.match(out, /^000201010212/);
  });

  test("never mutates the input payload", () => {
    const input = staticSample();
    buildDynamicQris(input, 500);
    assert.equal(input, staticSample());
  });

  test("is idempotent: re-pricing an existing dynamic payload is stable", () => {
    const once = buildDynamicQris(staticSample(), 777);
    assert.equal(buildDynamicQris(once, 777), once);
  });

  test("re-prices an already-dynamic payload", () => {
    const out = buildDynamicQris(DYNAMIC_SAMPLE, 5000);
    assert.match(out, /54045000/);
    assert.equal(crc16ccitt(out.slice(0, -4)), out.slice(-4));
  });

  test("handles 1-digit and 9-digit amounts", () => {
    const one = inspectQris(buildDynamicQris(staticSample(), 1), { allowDynamic: true });
    assert.equal(one.fields.find((f) => f.id === "54").value, "1");

    const big = buildDynamicQris(staticSample(), 999_999_999);
    assert.equal(inspectQris(big, { allowDynamic: true }).fields.find((f) => f.id === "54").value, "999999999");
    assert.equal(crc16ccitt(big.slice(0, -4)), big.slice(-4));
  });

  test("rejects zero, negative and fractional amounts", () => {
    for (const amount of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => buildDynamicQris(staticSample(), amount), ValidationError);
    }
  });

  test("keeps tag 54 positioned between currency and country", () => {
    const out = buildDynamicQris(staticSample(), 250);
    assert.ok(out.indexOf("5303360") < out.indexOf("5403250"));
    assert.ok(out.indexOf("5403250") < out.indexOf("5802ID"));
  });
});