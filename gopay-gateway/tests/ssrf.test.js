import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// Default (production) posture: private targets are NOT allowed. Each test file
// runs in its own process, so this does not leak into other suites.
process.env.NODE_ENV = "test";
process.env.DB_PATH = "data/test-ssrf.db";
process.env.LOG_DIR = "logs/test";
process.env.LOG_LEVEL = "silent";
process.env.API_KEY = "test-key-".padEnd(40, "x");
delete process.env.WEBHOOK_ALLOW_PRIVATE;

for (const f of ["data/test-ssrf.db", "data/test-ssrf.db-wal", "data/test-ssrf.db-shm"]) {
  try { fs.unlinkSync(f); } catch { /* first run */ }
}

let validateWebhookUrl;

before(async () => {
  ({ validateWebhookUrl } = await import("../src/webhook.js"));
});

describe("webhook ssrf guard", () => {
  const blocked = [
    ["loopback v4", "http://127.0.0.1:1234/x"],
    ["localhost", "http://localhost/x"],
    ["localhost subdomain", "http://api.localhost/x"],
    ["private 10/8", "http://10.1.2.3/x"],
    ["private 172.16/12", "http://172.20.0.1/x"],
    ["private 192.168/16", "http://192.168.0.5/x"],
    ["link-local metadata", "http://169.254.169.254/latest/meta-data"],
    ["cgnat", "http://100.64.0.1/x"],
    ["ipv6 loopback", "http://[::1]/x"],
    ["ipv6 unique local", "http://[fd00::1]/x"],
    ["internal tld", "http://metadata.internal/x"],
    ["file scheme", "file:///etc/passwd"],
    ["gopher scheme", "gopher://example.com/x"],
    ["garbage", "not a url"],
  ];

  for (const [label, url] of blocked) {
    test(`blocks ${label}`, () => {
      const result = validateWebhookUrl(url);
      assert.equal(result.ok, false, `expected blocked: ${url}`);
      assert.equal(typeof result.reason, "string");
    });
  }

  test("allows a public https target", () => {
    const result = validateWebhookUrl("https://example.com/hook");
    assert.equal(result.ok, true);
    assert.equal(result.url, "https://example.com/hook");
  });

  test("allows a public http target outside production", () => {
    assert.equal(validateWebhookUrl("http://example.com/hook").ok, true);
  });
});