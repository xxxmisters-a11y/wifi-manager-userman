import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";
import { logger } from "./logger.js";

const log = logger.child({ mod: "db" });

let db = null;

const MIGRATIONS = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS orders (
        id              TEXT PRIMARY KEY,
        ref             TEXT UNIQUE,
        base_amount     INTEGER NOT NULL,
        unique_offset   INTEGER NOT NULL DEFAULT 0,
        amount          INTEGER NOT NULL,
        status          TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','paid','expired','cancelled')),
        qris_code       TEXT NOT NULL,
        qris_image      TEXT,
        webhook_url     TEXT,
        metadata        TEXT,
        created_at      INTEGER NOT NULL,
        updated_at      INTEGER NOT NULL,
        expires_at      INTEGER NOT NULL,
        paid_at         INTEGER,
        paid_tx_id      TEXT,
        paid_amount     INTEGER,
        cancel_reason   TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_orders_status_expires ON orders(status, expires_at);
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_active_amount
        ON orders(amount) WHERE status = 'pending';

      CREATE TABLE IF NOT EXISTS payments (
        tx_id          TEXT PRIMARY KEY,
        amount         INTEGER NOT NULL,
        occurred_at    INTEGER NOT NULL,
        raw            TEXT,
        order_id       TEXT REFERENCES orders(id),
        matched_at     INTEGER NOT NULL,
        match_kind     TEXT NOT NULL DEFAULT 'unique_amount'
      );
      CREATE INDEX IF NOT EXISTS idx_payments_occurred ON payments(occurred_at DESC);
      CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id              TEXT PRIMARY KEY,
        order_id        TEXT NOT NULL REFERENCES orders(id),
        event           TEXT NOT NULL,
        url             TEXT NOT NULL,
        payload         TEXT NOT NULL,
        status          TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','delivering','delivered','failed')),
        attempts        INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER NOT NULL,
        last_error      TEXT,
        last_status     INTEGER,
        created_at      INTEGER NOT NULL,
        delivered_at    INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_webhook_due ON webhook_deliveries(status, next_attempt_at);
      CREATE INDEX IF NOT EXISTS idx_webhook_order ON webhook_deliveries(order_id);

      CREATE TABLE IF NOT EXISTS api_keys (
        id          TEXT PRIMARY KEY,
        label       TEXT NOT NULL,
        key_hash    TEXT NOT NULL UNIQUE,
        key_prefix  TEXT NOT NULL,
        scopes      TEXT NOT NULL DEFAULT 'read,write',
        created_at  INTEGER NOT NULL,
        last_used_at INTEGER,
        revoked_at  INTEGER
      );

      CREATE TABLE IF NOT EXISTS audit_log (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        actor      TEXT NOT NULL,
        action     TEXT NOT NULL,
        detail     TEXT,
        ip         TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

      CREATE TABLE IF NOT EXISTS settings (
        key        TEXT PRIMARY KEY,
        value      TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS alerts (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        level      TEXT NOT NULL,
        kind       TEXT NOT NULL,
        message    TEXT NOT NULL,
        detail     TEXT,
        created_at INTEGER NOT NULL,
        resolved_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alerts_open ON alerts(kind, resolved_at);
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE IF NOT EXISTS admin_sessions (
        id           TEXT PRIMARY KEY,
        username     TEXT NOT NULL,
        created_at   INTEGER NOT NULL,
        expires_at   INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        ip           TEXT,
        user_agent   TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at);

      CREATE TABLE IF NOT EXISTS login_attempts (
        ip           TEXT NOT NULL,
        window_start INTEGER NOT NULL,
        failures     INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (ip, window_start)
      );
    `,
  },
];

export function getDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  db = new DatabaseSync(config.dbPath, { timeout: 10_000 });
  // busy_timeout must be armed before touching journal_mode: switching to WAL
  // needs a brief exclusive lock, and two processes (gateway + admin panel)
  // open this file concurrently.
  db.exec("PRAGMA busy_timeout = 15000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA synchronous = NORMAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)");

  const applied = new Set(
    db.prepare("SELECT version FROM schema_migrations").all().map((r) => r.version)
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    log.info("Applying migration", { version: migration.version });
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
        migration.version,
        Date.now()
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  return db;
}

/**
 * SQLite has no nested transactions, so callers must not invoke this inside
 * another transaction. Every write path in this app funnels through here.
 */
export function transaction(fn) {
  const conn = getDb();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(conn);
    conn.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      conn.exec("ROLLBACK");
    } catch {
      /* already rolled back */
    }
    throw err;
  }
}

const now = () => Date.now();

// ---------------------------------------------------------------- orders ----

function rowToOrder(row) {
  if (!row) return null;
  return {
    id: row.id,
    ref: row.ref ?? null,
    baseAmount: row.base_amount,
    uniqueOffset: row.unique_offset,
    amount: row.amount,
    status: row.status,
    qrisCode: row.qris_code,
    webhookUrl: row.webhook_url ?? null,
    metadata: row.metadata ? JSON.parse(row.metadata) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    expiresAt: row.expires_at,
    paidAt: row.paid_at ?? null,
    paidTxId: row.paid_tx_id ?? null,
    paidAmount: row.paid_amount ?? null,
    cancelReason: row.cancel_reason ?? null,
  };
}

export const orders = {
  create(order) {
    const ts = now();
    getDb()
      .prepare(
        `INSERT INTO orders (id, ref, base_amount, unique_offset, amount, status, qris_code,
           webhook_url, metadata, created_at, updated_at, expires_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        order.id,
        order.ref,
        order.baseAmount,
        order.uniqueOffset,
        order.amount,
        order.qrisCode,
        order.webhookUrl,
        order.metadata ? JSON.stringify(order.metadata) : null,
        ts,
        ts,
        order.expiresAt
      );
    return orders.get(order.id);
  },

  get(id) {
    return rowToOrder(getDb().prepare("SELECT * FROM orders WHERE id = ?").get(id));
  },

  getByRef(ref) {
    return rowToOrder(getDb().prepare("SELECT * FROM orders WHERE ref = ?").get(ref));
  },

  isAmountAvailable(amount) {
    return !getDb()
      .prepare("SELECT 1 FROM orders WHERE amount = ? AND status = 'pending'")
      .get(amount);
  },

  /** Amounts currently reserved by pending orders, used to pick a unique offset. */
  pendingAmounts() {
    return getDb()
      .prepare("SELECT amount FROM orders WHERE status = 'pending'")
      .all()
      .map((r) => r.amount);
  },

  listPending() {
    return getDb()
      .prepare("SELECT * FROM orders WHERE status = 'pending' ORDER BY created_at ASC")
      .all()
      .map(rowToOrder);
  },

  list({ status, limit = 50, offset = 0, search } = {}) {
    const clauses = [];
    const params = [];
    if (status && status !== "all") {
      clauses.push("status = ?");
      params.push(status);
    }
    if (search) {
      clauses.push("(id LIKE ? OR ref LIKE ? OR CAST(amount AS TEXT) LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    return getDb()
      .prepare(`SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset)
      .map(rowToOrder);
  },

  count({ status, search } = {}) {
    const clauses = [];
    const params = [];
    if (status && status !== "all") {
      clauses.push("status = ?");
      params.push(status);
    }
    if (search) {
      clauses.push("(id LIKE ? OR ref LIKE ? OR CAST(amount AS TEXT) LIKE ?)");
      const like = `%${search}%`;
      params.push(like, like, like);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    return getDb().prepare(`SELECT COUNT(*) AS n FROM orders ${where}`).get(...params).n;
  },

  /**
   * `expired`/`cancelled` orders are still settleable: the buyer may have paid
   * within the window and the settlement lands moments later. Money that
   * arrived must never be left unattributed just because the clock ran out.
   */
  markPaid({ id, txId, paidAmount, paidAt }) {
    const result = getDb()
      .prepare(
        `UPDATE orders SET status = 'paid', paid_at = ?, paid_tx_id = ?, paid_amount = ?,
           cancel_reason = NULL, updated_at = ?
         WHERE id = ? AND status IN ('pending','expired','cancelled')`
      )
      .run(paidAt ?? now(), txId, paidAmount, now(), id);
    return result.changes > 0;
  },

  expire(id, reason = "timeout") {
    return (
      getDb()
        .prepare(
          "UPDATE orders SET status = 'expired', cancel_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'"
        )
        .run(reason, now(), id).changes > 0
    );
  },

  cancel(id, reason = "cancelled_by_client") {
    return (
      getDb()
        .prepare(
          "UPDATE orders SET status = 'cancelled', cancel_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'"
        )
        .run(reason, now(), id).changes > 0
    );
  },

  expireDue(limit = 200) {
    const due = getDb()
      .prepare("SELECT id FROM orders WHERE status = 'pending' AND expires_at <= ? LIMIT ?")
      .all(now(), limit);
    for (const row of due) orders.expire(row.id, "timeout");
    return due.map((r) => r.id);
  },

  stats() {
    const r = getDb()
      .prepare(
        `SELECT
           SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) AS paid,
           SUM(CASE WHEN status='expired' THEN 1 ELSE 0 END) AS expired,
           SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) AS cancelled,
           COALESCE(SUM(CASE WHEN status='paid' THEN paid_amount ELSE 0 END),0) AS paid_total,
           COALESCE(SUM(CASE WHEN status='pending' THEN amount ELSE 0 END),0) AS pending_total,
           COUNT(*) AS total
         FROM orders`
      )
      .get();
    return {
      pending: r.pending ?? 0,
      paid: r.paid ?? 0,
      expired: r.expired ?? 0,
      cancelled: r.cancelled ?? 0,
      paidTotal: r.paid_total ?? 0,
      pendingTotal: r.pending_total ?? 0,
      total: r.total ?? 0,
    };
  },

  todayStats(tzOffsetMs = 7 * 3600_000) {
    const start = new Date();
    const local = new Date(Date.now() + tzOffsetMs);
    local.setUTCHours(0, 0, 0, 0);
    const dayStart = local.getTime() - tzOffsetMs;
    return getDb()
      .prepare(
        `SELECT COUNT(*) AS orders,
                COALESCE(SUM(CASE WHEN status='paid' THEN paid_amount ELSE 0 END),0) AS paid_total,
                SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) AS paid_count
         FROM orders WHERE created_at >= ?`
      )
      .get(dayStart);
  },
};

// -------------------------------------------------------------- payments ----

export const payments = {
  /**
   * Idempotent insert: the upstream feed is polled repeatedly and may reorder,
   * so the same tx id must never produce a second ledger row or a second match.
   */
  record({ txId, amount, occurredAt, raw, orderId = null, matchKind = "unique_amount" }) {
    const result = getDb()
      .prepare(
        `INSERT INTO payments (tx_id, amount, occurred_at, raw, order_id, matched_at, match_kind)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tx_id) DO NOTHING`
      )
      .run(txId, amount, occurredAt, raw ? JSON.stringify(raw) : null, orderId, now(), matchKind);
    return result.changes > 0;
  },

  get(txId) {
    return getDb().prepare("SELECT * FROM payments WHERE tx_id = ?").get(txId);
  },

  attachOrder(txId, orderId, matchKind) {
    return (
      getDb()
        .prepare(
          "UPDATE payments SET order_id = ?, match_kind = ?, matched_at = ? WHERE tx_id = ? AND order_id IS NULL"
        )
        .run(orderId, matchKind, now(), txId).changes > 0
    );
  },

  list({ limit = 50, offset = 0 } = {}) {
    return getDb()
      .prepare(
        `SELECT p.*, o.ref AS order_ref FROM payments p
         LEFT JOIN orders o ON o.id = p.order_id
         ORDER BY p.occurred_at DESC LIMIT ? OFFSET ?`
      )
      .all(limit, offset)
      .map((r) => ({
        txId: r.tx_id,
        amount: r.amount,
        occurredAt: r.occurred_at,
        orderId: r.order_id,
        orderRef: r.order_ref,
        matchKind: r.match_kind,
        matchedAt: r.matched_at,
      }));
  },

  count() {
    return getDb().prepare("SELECT COUNT(*) AS n FROM payments").get().n;
  },

  /** Payments that arrived but matched no order — real money, needs attention. */
  unmatched(limit = 50) {
    return getDb()
      .prepare(
        "SELECT * FROM payments WHERE order_id IS NULL ORDER BY occurred_at DESC LIMIT ?"
      )
      .all(limit)
      .map((r) => ({ txId: r.tx_id, amount: r.amount, occurredAt: r.occurred_at }));
  },

  recentSince(sinceMs) {
    return getDb()
      .prepare("SELECT * FROM payments WHERE occurred_at >= ? ORDER BY occurred_at ASC")
      .all(sinceMs);
  },

  sumBetween(fromMs, toMs) {
    return getDb()
      .prepare(
        "SELECT COALESCE(SUM(amount),0) AS total, COUNT(*) AS n FROM payments WHERE occurred_at >= ? AND occurred_at <= ?"
      )
      .get(fromMs, toMs);
  },
};

// ------------------------------------------------------------- webhooks ----

export const webhooks = {
  enqueue({ id, orderId, event, url, payload, nextAttemptAt }) {
    getDb()
      .prepare(
        `INSERT INTO webhook_deliveries (id, order_id, event, url, payload, status, attempts, next_attempt_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?)`
      )
      .run(id, orderId, event, url, JSON.stringify(payload), nextAttemptAt ?? now(), now());
    return id;
  },

  due(limit = 20) {
    return getDb()
      .prepare(
        `SELECT * FROM webhook_deliveries
         WHERE status = 'pending' AND next_attempt_at <= ?
         ORDER BY next_attempt_at ASC LIMIT ?`
      )
      .all(now(), limit)
      .map((r) => ({
        id: r.id,
        orderId: r.order_id,
        event: r.event,
        url: r.url,
        payload: JSON.parse(r.payload),
        attempts: r.attempts,
      }));
  },

  markDelivered(id, statusCode) {
    getDb()
      .prepare(
        "UPDATE webhook_deliveries SET status='delivered', attempts=attempts+1, last_status=?, delivered_at=?, last_error=NULL WHERE id=?"
      )
      .run(statusCode, now(), id);
  },

  markRetry(id, { statusCode, error, nextAttemptAt }) {
    getDb()
      .prepare(
        "UPDATE webhook_deliveries SET attempts=attempts+1, next_attempt_at=?, last_error=?, last_status=? WHERE id=?"
      )
      .run(nextAttemptAt, error ?? null, statusCode ?? null, id);
  },

  markFailed(id, { statusCode, error }) {
    getDb()
      .prepare(
        "UPDATE webhook_deliveries SET status='failed', attempts=attempts+1, last_error=?, last_status=? WHERE id=?"
      )
      .run(error ?? null, statusCode ?? null, id);
  },

  list({ limit = 50, offset = 0, status } = {}) {
    const where = status && status !== "all" ? "WHERE status = ?" : "";
    const params = status && status !== "all" ? [status] : [];
    return getDb()
      .prepare(
        `SELECT * FROM webhook_deliveries ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset)
      .map((r) => ({
        id: r.id,
        orderId: r.order_id,
        event: r.event,
        url: r.url,
        status: r.status,
        attempts: r.attempts,
        lastError: r.last_error,
        lastStatus: r.last_status,
        createdAt: r.created_at,
        deliveredAt: r.delivered_at,
      }));
  },

  stats() {
    return getDb()
      .prepare(
        `SELECT
           SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered,
           SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,
           COUNT(*) AS total FROM webhook_deliveries`
      )
      .get();
  },

  requeue(id) {
    return (
      getDb()
        .prepare(
          "UPDATE webhook_deliveries SET status='pending', next_attempt_at=?, last_error=NULL WHERE id=? AND status='failed'"
        )
        .run(now(), id).changes > 0
    );
  },
};

// ------------------------------------------------------------- api keys ----

export const apiKeys = {
  count() {
    return getDb().prepare("SELECT COUNT(*) AS n FROM api_keys WHERE revoked_at IS NULL").get().n;
  },

  insert({ id, label, keyHash, keyPrefix, scopes }) {
    getDb()
      .prepare(
        "INSERT INTO api_keys (id, label, key_hash, key_prefix, scopes, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(id, label, keyHash, keyPrefix, scopes, now());
  },

  findByHash(keyHash) {
    return getDb()
      .prepare("SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL")
      .get(keyHash);
  },

  touch(id) {
    // Throttled by the auth layer; a write per request would churn the WAL.
    getDb().prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(now(), id);
  },

  list() {
    return getDb()
      .prepare("SELECT * FROM api_keys ORDER BY created_at DESC")
      .all()
      .map((r) => ({
        id: r.id,
        label: r.label,
        prefix: r.key_prefix,
        scopes: r.scopes.split(","),
        createdAt: r.created_at,
        lastUsedAt: r.last_used_at,
        revokedAt: r.revoked_at,
      }));
  },

  revoke(id) {
    return (
      getDb()
        .prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
        .run(now(), id).changes > 0
    );
  },
};

// --------------------------------------------------------------- audit ----

export const audit = {
  write({ actor, action, detail, ip }) {
    getDb()
      .prepare("INSERT INTO audit_log (actor, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(actor, action, detail ? JSON.stringify(detail) : null, ip ?? null, now());
  },

  list(limit = 100) {
    return getDb()
      .prepare("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?")
      .all(limit)
      .map((r) => ({
        id: r.id,
        actor: r.actor,
        action: r.action,
        detail: r.detail ? JSON.parse(r.detail) : null,
        ip: r.ip,
        createdAt: r.created_at,
      }));
  },
};

// ------------------------------------------------------------- settings ----

export const settings = {
  get(key, fallback = null) {
    const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key);
    return row ? row.value : fallback;
  },

  set(key, value) {
    getDb()
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, value, now());
  },

  all() {
    const out = {};
    for (const row of getDb().prepare("SELECT key, value FROM settings").all()) {
      out[row.key] = row.value;
    }
    return out;
  },
};

// --------------------------------------------------------------- alerts ----

export const alerts = {
  raise({ level = "warn", kind, message, detail }) {
    const open = getDb()
      .prepare("SELECT id FROM alerts WHERE kind = ? AND resolved_at IS NULL")
      .get(kind);
    if (open) {
      getDb()
        .prepare("UPDATE alerts SET message = ?, detail = ?, created_at = ? WHERE id = ?")
        .run(message, detail ? JSON.stringify(detail) : null, now(), open.id);
      return open.id;
    }
    const result = getDb()
      .prepare(
        "INSERT INTO alerts (level, kind, message, detail, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(level, kind, message, detail ? JSON.stringify(detail) : null, now());
    return Number(result.lastInsertRowid);
  },

  resolve(kind) {
    getDb()
      .prepare("UPDATE alerts SET resolved_at = ? WHERE kind = ? AND resolved_at IS NULL")
      .run(now(), kind);
  },

  open() {
    return getDb()
      .prepare("SELECT * FROM alerts WHERE resolved_at IS NULL ORDER BY created_at DESC")
      .all()
      .map((r) => ({
        id: r.id,
        level: r.level,
        kind: r.kind,
        message: r.message,
        detail: r.detail ? JSON.parse(r.detail) : null,
        createdAt: r.created_at,
      }));
  },

  recent(limit = 50) {
    return getDb()
      .prepare("SELECT * FROM alerts ORDER BY created_at DESC LIMIT ?")
      .all(limit)
      .map((r) => ({
        id: r.id,
        level: r.level,
        kind: r.kind,
        message: r.message,
        detail: r.detail ? JSON.parse(r.detail) : null,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
      }));
  },
};

export const sessions = {
  create({ id, username, ttlMs, ip, userAgent }) {
    const ts = now();
    getDb()
      .prepare(
        "INSERT INTO admin_sessions (id, username, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(id, username, ts, ts + ttlMs, ts, ip ?? null, userAgent?.slice(0, 300) ?? null);
  },

  get(id) {
    return getDb().prepare("SELECT * FROM admin_sessions WHERE id = ?").get(id);
  },

  touch(id, ttlMs) {
    getDb()
      .prepare("UPDATE admin_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?")
      .run(now(), now() + ttlMs, id);
  },

  delete(id) {
    return getDb().prepare("DELETE FROM admin_sessions WHERE id = ?").run(id).changes > 0;
  },

  deleteAllFor(username) {
    return getDb().prepare("DELETE FROM admin_sessions WHERE username = ?").run(username).changes;
  },

  purgeExpired() {
    return getDb().prepare("DELETE FROM admin_sessions WHERE expires_at < ?").run(now()).changes;
  },

  list() {
    return getDb()
      .prepare("SELECT id, username, created_at, expires_at, last_seen_at, ip FROM admin_sessions WHERE expires_at > ? ORDER BY last_seen_at DESC")
      .all(now())
      .map((r) => ({
        id: r.id.slice(0, 8),
        username: r.username,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        lastSeenAt: r.last_seen_at,
        ip: r.ip,
      }));
  },
};

/**
 * Brute-force protection for the admin login: failures are counted per IP in a
 * rolling 15-minute window, which is cheap to maintain and survives restarts.
 */
export const loginAttempts = {
  windowMs: 15 * 60_000,
  maxFailures: 8,

  bucket(ip, at = now()) {
    return Math.floor(at / this.windowMs) * this.windowMs;
  },

  failures(ip) {
    const row = getDb()
      .prepare("SELECT failures FROM login_attempts WHERE ip = ? AND window_start = ?")
      .get(ip, this.bucket(ip));
    return row?.failures ?? 0;
  },

  record(ip, success) {
    const bucket = this.bucket(ip);
    if (success) {
      getDb()
        .prepare("DELETE FROM login_attempts WHERE ip = ?")
        .run(ip);
      return;
    }
    getDb()
      .prepare(
        `INSERT INTO login_attempts (ip, window_start, failures) VALUES (?, ?, 1)
         ON CONFLICT(ip, window_start) DO UPDATE SET failures = failures + 1`
      )
      .run(ip, bucket);
    // Opportunistic cleanup: keep the table from growing across windows.
    getDb()
      .prepare("DELETE FROM login_attempts WHERE window_start < ?")
      .run(bucket - this.windowMs * 4);
  },

  blocked(ip) {
    return this.failures(ip) >= this.maxFailures;
  },
};

export function closeDb() {
  if (!db) return;
  try {
    db.close();
  } catch {
    /* already closed */
  }
  db = null;
}

export default {
  getDb,
  transaction,
  orders,
  payments,
  webhooks,
  apiKeys,
  audit,
  settings,
  alerts,
  sessions,
  loginAttempts,
  closeDb,
};