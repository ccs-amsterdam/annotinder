import { serve } from "@hono/node-server";
import { createServer } from "./app.js";
import { describeConfig, readConfig } from "./config.js";
import { describeDatabase, openDatabase } from "./database.js";
import { studies } from "./db/schema/index.js";
import { seed } from "./seed.js";
import { DiskFileStore } from "./shared/files.js";
import { deleteOldLogs } from "./shared/retention.js";
import { sweepExpiredSessions } from "./shared/sessions.js";
import { releaseIdleSetsEverywhere } from "./shared/setHandout.js";

// Node entry point: the settings (config.ts), the database, the app.

const config = readConfig(process.env);
const { port, host, demo, filesDir, retention, ...options } = config;

const db = await openDatabase();
// Development: an empty database gets a demo study.
if (demo && (await db.$count(studies)) === 0) await seed(db);

const { app, server: appServer } = createServer(db, {
  ...options,
  files: new DiskFileStore(filesDir),
  log: console.log,
});

const server = serve({ fetch: app.fetch, port, ...(host ? { hostname: host } : {}) }, (info) => {
  console.log(`@annotinder/server listening on http://localhost:${info.port} (${describeDatabase()})`);
  const { lines, warnings } = describeConfig(config);
  for (const line of lines) console.log(`  ${line}`);
  for (const warning of warnings) console.warn(`  WARNING: ${warning}`);
});

// Every hour: ended sessions, old logs, keys' activity still in memory, and coder sets that waited too long
const stopSweeping = sweepExpiredSessions(
  db,
  config.loginLimits,
  (ended) => void appServer.login?.tokens.revoke(ended),
  undefined,
  [
    () => deleteOldLogs(db, retention),
    () => appServer.keyUsage.flush(),
    () => releaseIdleSetsEverywhere(db, (studyId) => appServer.deployments.bumpRevision(studyId)),
  ],
);

// No new connections; keys' activity still in memory is written; then the open
// connections end (event streams never end by themselves), and the database
const shutdown = () => {
  stopSweeping();
  server.close();
  void appServer.keyUsage
    .flush()
    .catch((error) => console.error("Writing keys' activity failed", error))
    .then(() => {
      if ("closeAllConnections" in server) server.closeAllConnections();
      return db.close();
    })
    .finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
