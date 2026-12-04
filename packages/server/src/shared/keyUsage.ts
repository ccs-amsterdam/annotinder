import { and, desc, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { KEY_USAGE_DAYS, type KeyUsageDay } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { apiKeyUsage } from "../db/schema/index.js";

// A key's activity per day (`api_key_usage`, docs/security.md "Logs and
// retention"): not a log of requests, but per key and day (UTC) how many
// requests it made, how many of them wrote (not GET), and the client
// address it last came from. Counted in memory and written, with the key's
// `last_used`, at most once a minute per key: a busy key costs no write per
// request. What is still in memory is written before the counts are read
// (only the listed keys'), at the hourly sweep and at shutdown. A write
// that fails keeps its counts in memory for the next one. Requests through MCP count once per
// MCP call (mcp/index.ts), not per request it makes inside the server.

/** A key's counts are written once its last write is this old. */
export const KEY_USAGE_WRITE_EVERY_MS = 60_000;

interface Counts {
  keyId: number;
  day: string;
  requests: number;
  writes: number;
  address: string | null;
  lastUsed: Date;
}

/** A day (UTC) as `YYYY-MM-DD`. */
export const utcDay = (at: Date) => at.toISOString().slice(0, 10);

export class KeyUsage {
  /** The counts not written yet, per key and day (`<keyId> <day>`). */
  private counts = new Map<string, Counts>();
  /** When each key's counts were last written (ms); forgotten once that is a minute ago (`flush`). */
  private written = new Map<number, number>();

  constructor(private db: Db) {}

  /**
   * Counts a request of a key; writes its counts when they were last
   * written a minute ago or more. A write that fails is logged, not the
   * request's error: its counts stay in memory for the next write.
   */
  async record(keyId: number, request: { write: boolean; address: string | null }): Promise<void> {
    const now = new Date();
    const day = utcDay(now);
    const at = `${keyId} ${day}`;
    const counts = this.counts.get(at) ?? { keyId, day, requests: 0, writes: 0, address: null, lastUsed: now };
    counts.requests += 1;
    if (request.write) counts.writes += 1;
    counts.address = request.address ?? counts.address;
    counts.lastUsed = now;
    this.counts.set(at, counts);
    if (now.getTime() - (this.written.get(keyId) ?? 0) < KEY_USAGE_WRITE_EVERY_MS) return;
    await this.writeKeys([keyId]).catch((error: unknown) => console.error("Writing a key's activity failed", error));
  }

  /** Writes the counts still in memory: of these keys, or of every key. */
  async flush(keyIds?: number[]): Promise<void> {
    await this.writeKeys(keyIds ?? [...this.counts.values()].map((c) => c.keyId));
    const old = Date.now() - KEY_USAGE_WRITE_EVERY_MS;
    for (const [keyId, at] of this.written) if (at <= old) this.written.delete(keyId);
  }

  private async writeKeys(keyIds: number[]): Promise<void> {
    const wanted = new Set(keyIds);
    for (const [at, counts] of [...this.counts]) if (wanted.has(counts.keyId)) await this.write(at, counts);
  }

  private async write(at: string, counts: Counts): Promise<void> {
    this.counts.delete(at);
    this.written.set(counts.keyId, Date.now());
    try {
      // A key deleted meanwhile (with its account) has nothing to add to
      await this.db.execute(sql`
        WITH used AS (
          UPDATE api_keys SET last_used = GREATEST(last_used, ${counts.lastUsed.toISOString()}::timestamptz)
          WHERE id = ${counts.keyId} RETURNING id
        )
        INSERT INTO api_key_usage (key_id, day, requests, writes, last_address)
        SELECT id, ${counts.day}::date, ${counts.requests}, ${counts.writes}, ${counts.address} FROM used
        ON CONFLICT (key_id, day) DO UPDATE SET
          requests = api_key_usage.requests + excluded.requests,
          writes = api_key_usage.writes + excluded.writes,
          last_address = COALESCE(excluded.last_address, api_key_usage.last_address)`);
    } catch (error) {
      this.putBack(at, counts);
      throw error;
    }
  }

  /** Counts whose write failed: back in memory, with what was counted meanwhile. */
  private putBack(at: string, failed: Counts): void {
    const since = this.counts.get(at);
    if (!since) {
      this.counts.set(at, failed);
      return;
    }
    since.requests += failed.requests;
    since.writes += failed.writes;
    since.address ??= failed.address;
  }
}

/** The days a key list shows, oldest first: the last `KEY_USAGE_DAYS`, today included. */
function shownDays(today = new Date()): string[] {
  return Array.from({ length: KEY_USAGE_DAYS }, (_, i) =>
    utcDay(new Date(today.getTime() - (KEY_USAGE_DAYS - 1 - i) * 86_400_000)),
  );
}

/** The keys' activity per day of the last `KEY_USAGE_DAYS` days, oldest first (days without requests too). */
export async function keyUsageDays(db: Db, keyIds: number[]): Promise<Map<number, KeyUsageDay[]>> {
  const days = shownDays();
  const rows = keyIds.length
    ? await db
        .select({
          keyId: apiKeyUsage.keyId,
          day: apiKeyUsage.day,
          requests: apiKeyUsage.requests,
          writes: apiKeyUsage.writes,
        })
        .from(apiKeyUsage)
        .where(and(inArray(apiKeyUsage.keyId, keyIds), gte(apiKeyUsage.day, days[0]!)))
    : [];
  return new Map(
    keyIds.map((keyId) => [
      keyId,
      days.map((day) => {
        const row = rows.find((r) => r.keyId === keyId && r.day === day);
        return { day, requests: row?.requests ?? 0, writes: row?.writes ?? 0 };
      }),
    ]),
  );
}

/** The client address each key last came from (of the days still kept); absent: none known. */
export async function keyLastAddresses(db: Db, keyIds: number[]): Promise<Map<number, string>> {
  if (keyIds.length === 0) return new Map();
  const rows = await db
    .selectDistinctOn([apiKeyUsage.keyId], { keyId: apiKeyUsage.keyId, address: apiKeyUsage.lastAddress })
    .from(apiKeyUsage)
    .where(and(inArray(apiKeyUsage.keyId, keyIds), isNotNull(apiKeyUsage.lastAddress)))
    .orderBy(apiKeyUsage.keyId, desc(apiKeyUsage.day));
  return new Map(rows.map((r) => [r.keyId, r.address!]));
}
