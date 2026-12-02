import { and, desc, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { KEY_USAGE_DAYS, type KeyUsageDay } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { apiKeyUsage } from "../db/schema/index.js";

// A key's activity per day (`api_key_usage`, docs/security.md "Logs and
// retention"): not a log of requests, but per key and day (UTC) how many
// requests it made, how many of them wrote (not GET), and the client
// address it last came from. Counted in memory and written, with the key's
// `last_used`, at most once a minute per key: a busy key costs no write per
// request. What is still in memory is written before the counts are read,
// at the hourly sweep and at shutdown. Requests through MCP count once per
// MCP call (mcp/index.ts), not per request it makes inside the server.

/** A key's counts are written once its last write is this old. */
export const KEY_USAGE_WRITE_EVERY_MS = 60_000;

interface Counts {
  day: string;
  requests: number;
  writes: number;
  address: string | null;
  lastUsed: Date;
}

/** A day (UTC) as `YYYY-MM-DD`. */
export const utcDay = (at: Date) => at.toISOString().slice(0, 10);

export class KeyUsage {
  private counts = new Map<number, Counts>();
  /** When each key's counts were last written (ms). */
  private written = new Map<number, number>();

  constructor(private db: Db) {}

  /** Counts a request of a key; writes its counts when they were last written a minute ago or more. */
  async record(keyId: number, request: { write: boolean; address: string | null }): Promise<void> {
    const now = new Date();
    const day = utcDay(now);
    // A new day: the day before is written first
    if (this.counts.get(keyId)?.day !== day) await this.write(keyId);
    const counts = this.counts.get(keyId) ?? { day, requests: 0, writes: 0, address: null, lastUsed: now };
    counts.requests += 1;
    if (request.write) counts.writes += 1;
    counts.address = request.address ?? counts.address;
    counts.lastUsed = now;
    this.counts.set(keyId, counts);
    if (now.getTime() - (this.written.get(keyId) ?? 0) >= KEY_USAGE_WRITE_EVERY_MS) await this.write(keyId);
  }

  /** Writes every key's counts that are still in memory. */
  async flush(): Promise<void> {
    for (const keyId of [...this.counts.keys()]) await this.write(keyId);
  }

  private async write(keyId: number): Promise<void> {
    const counts = this.counts.get(keyId);
    if (!counts) return;
    this.counts.delete(keyId);
    this.written.set(keyId, Date.now());
    // A key deleted meanwhile (with its account) has nothing to add to
    await this.db.execute(sql`
      WITH used AS (
        UPDATE api_keys SET last_used = GREATEST(last_used, ${counts.lastUsed.toISOString()}::timestamptz)
        WHERE id = ${keyId} RETURNING id
      )
      INSERT INTO api_key_usage (key_id, day, requests, writes, last_address)
      SELECT id, ${counts.day}::date, ${counts.requests}, ${counts.writes}, ${counts.address} FROM used
      ON CONFLICT (key_id, day) DO UPDATE SET
        requests = api_key_usage.requests + excluded.requests,
        writes = api_key_usage.writes + excluded.writes,
        last_address = COALESCE(excluded.last_address, api_key_usage.last_address)`);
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
