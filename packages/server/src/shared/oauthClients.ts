import { and, eq, lt, notExists, notInArray, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { apiKeys, oauthClients } from "../db/schema/index.js";
import { KNOWN_CLIENT_IDS } from "../knownClients.js";

// AI assistants that registered themselves (oauth.ts, dynamic client
// registration) and never got a key: anyone can register one, so they
// don't stay. Known clients (knownClients.ts) always stay.

/** How long a registered client without a key is kept. */
const UNUSED_CLIENT_DAYS = 7;

/** Deletes clients that registered themselves over a week ago and never got a key (with their requests). */
export async function deleteUnusedOAuthClients(db: Db): Promise<number> {
  const deleted = await db
    .delete(oauthClients)
    .where(
      and(
        eq(oauthClients.kind, "registered"),
        notInArray(oauthClients.clientId, KNOWN_CLIENT_IDS),
        lt(oauthClients.created, sql`now() - make_interval(days => ${UNUSED_CLIENT_DAYS})`),
        notExists(
          db
            .select({ one: sql`1` })
            .from(apiKeys)
            .where(eq(apiKeys.clientId, oauthClients.clientId)),
        ),
      ),
    )
    .returning({ clientId: oauthClients.clientId });
  return deleted.length;
}
