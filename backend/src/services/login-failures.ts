/**
 * Catatan login gagal (in-memory) untuk deteksi lonjakan.
 * Sengaja tanpa persistensi — cukup untuk pola 30 menit terakhir;
 * restart backend mengosongkan (pola serangan akan tercatat lagi cepat).
 */

const WINDOW_MS = 30 * 60 * 1000;

const byIdentifier = new Map<string, number[]>();
const byIp = new Map<string, number[]>();

function push(map: Map<string, number[]>, key: string) {
  const now = Date.now();
  const list = (map.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  map.set(key, list);
}

/** Catat satu kegagalan login (identifier bisa username/email apa pun) */
export function recordLoginFailure(identifier: string, ip?: string): void {
  const key = (identifier || 'unknown').toLowerCase();
  push(byIdentifier, key);
  if (ip) push(byIp, ip);
}

/** Ringkasan kegagalan dalam jendela waktu: total + pelaku teratas */
export function failureSummary(minCount = 3): {
  total: number;
  topIdentifiers: Array<{ identifier: string; count: number }>;
  topIps: Array<{ ip: string; count: number }>;
} {
  const now = Date.now();
  const take = (map: Map<string, number[]>) =>
    Array.from(map.entries())
      .map(([k, list]) => ({ key: k, count: list.filter((t) => now - t < WINDOW_MS).length }))
      .filter((e) => e.count >= minCount)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

  const ids = take(byIdentifier);
  const ips = take(byIp);
  const total = Array.from(byIdentifier.values()).reduce(
    (s, list) => s + list.filter((t) => now - t < WINDOW_MS).length,
    0
  );
  return {
    total,
    topIdentifiers: ids.map((e) => ({ identifier: e.key, count: e.count })),
    topIps: ips.map((e) => ({ ip: e.key, count: e.count })),
  };
}
