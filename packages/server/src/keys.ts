import { parseArgs } from "node:util";
import { API_SCOPES, KeyScopesSchema } from "@annotinder/contracts";
import { describeDatabase, openDatabase } from "./database.js";
import { createApiKey, ensureUser, listApiKeys, revokeApiKey, setServerRole } from "./shared/accounts.js";

// Managing researchers' API keys from the server's machine, e.g. a key
// for a researcher's scripts:
//
//   pnpm --filter @annotinder/server keys create --email a@uni.nl --label "R scripts" --role researcher
//   pnpm --filter @annotinder/server keys create --email a@uni.nl --scopes studies:read,units:read,results:read --expires-days 90
//   pnpm --filter @annotinder/server keys list --email a@uni.nl
//   pnpm --filter @annotinder/server keys revoke --email a@uni.nl --id 3
//
// Uses the same database settings as the server (DATABASE_URL, PGLITE_DIR).
// A PGlite database can't be opened by two processes: stop the server first.

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    email: { type: "string" },
    label: { type: "string" },
    id: { type: "string" },
    role: { type: "string" },
    scopes: { type: "string" },
    "expires-days": { type: "string" },
  },
});
const command = positionals[0];
if (!["create", "list", "revoke"].includes(command ?? "") || !values.email) {
  console.error(
    "Usage: keys create|list|revoke --email <email> [--label <label>] [--id <key id>] [--role user|researcher|admin]\n" +
      `  create: [--scopes <${API_SCOPES.join(",")}> (default: all but coders:details)] [--expires-days <days> (default: never)]`,
  );
  process.exit(1);
}

const db = await openDatabase();
try {
  const user = await ensureUser(db, values.email);
  // The account role (docs/accounts.md): a researcher creates studies, an admin manages the server
  // (in the web client: a key acts as a researcher at most, researcher/auth.ts).
  if (values.role) {
    if (!["user", "researcher", "admin"].includes(values.role)) throw new Error("--role is user, researcher or admin");
    await setServerRole(db, user.id, values.role as "user" | "researcher" | "admin", "keys command");
  }
  console.error(`${describeDatabase()}, user ${user.email}`);
  if (command === "create") {
    // Made on the server by its operator; like any key, it never does sensitive actions (researcher/auth.ts)
    const scopes = values.scopes
      ? KeyScopesSchema.parse(values.scopes.split(",").map((s) => s.trim()))
      : API_SCOPES.filter((s) => s !== "coders:details");
    const days = values["expires-days"] ? Number(values["expires-days"]) : null;
    if (days !== null && !(Number.isInteger(days) && days > 0))
      throw new Error("--expires-days is a whole number of days");
    const expiresAt = days ? new Date(Date.now() + days * 86_400_000) : null;
    const key = await createApiKey(db, user.id, { label: values.label ?? "API key", scopes, expiresAt });
    console.error(`Created key ${key.id} (${key.label}). It is shown only now:`);
    console.log(key.key);
  } else if (command === "list") {
    for (const key of await listApiKeys(db, user.id)) {
      const state = key.revokedAt
        ? `revoked ${key.revokedAt.toISOString()}`
        : `last used ${key.lastUsed?.toISOString() ?? "never"}`;
      const expires = key.expiresAt ? `expires ${key.expiresAt.toISOString()}` : "no expiry";
      console.log(`${key.id}\t${key.prefix}…\t${key.label}\t${key.scopes.join(",")}\t${expires}\t${state}`);
    }
  } else {
    const key = values.id ? await revokeApiKey(db, user.id, Number(values.id)) : null;
    if (!key) throw new Error("No such key for this user (--id)");
    console.log(`Revoked key ${key.id} (${key.label})`);
  }
} finally {
  await db.close();
}
