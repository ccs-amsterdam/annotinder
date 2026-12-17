import { DESIGN_FORMAT_VERSION, upgradeDesign } from "@annotinder/contracts";
import { eq, lt } from "drizzle-orm";
import { DATA_STEPS, type DataStep } from "./dataSteps.js";
import { dataSteps, designVersions } from "./schema/index.js";
import type { Db } from "./index.js";

// What a database needs after its SQL migrations (docs/architecture.md
// "Upgrades"): the data steps it hasn't had (db/dataSteps.ts), then its
// designs of an older format brought to the current one by the design
// upgrade chain (contracts design/upgrade.ts). SQL migrations never touch
// design JSON: the chain is the one place that converts designs, for the
// database, a study import and a design file alike. The data steps run
// first, on the designs as they were: a step that moves something out of
// the design reads it in the old format.

/**
 * Applies the data steps this database hasn't had, then upgrades its
 * designs; each in its own transaction. Returns the names of the steps it ran.
 */
export async function upgradeDatabase(db: Db): Promise<string[]> {
  const done = new Set((await db.select({ name: dataSteps.name }).from(dataSteps)).map((r) => r.name));
  const due = DATA_STEPS.filter((s) => !done.has(s.name));
  for (const step of due) {
    await db.transaction(async (tx) => {
      await step.run(tx);
      await tx.insert(dataSteps).values({ name: step.name });
    });
  }
  await db.transaction((tx) => upgradeDesigns(tx));
  return due.map((s) => s.name);
}

/**
 * Applies the data steps a study export needs, on its rows loaded into a
 * database of their own (shared/studyExport.ts): those of the migrations
 * after the export's (`exportedAt`, the export's last migration index). A
 * server applies a migration's steps right after it, so the export already
 * had the earlier ones. Then upgrades its designs.
 */
export async function upgradeImported(db: Db, exportedAt: number): Promise<void> {
  const due: DataStep[] = DATA_STEPS.filter((s) => s.after > exportedAt);
  for (const step of due) await step.run(db);
  await upgradeDesigns(db);
}

/** Design versions of an older format, in the current one (also the deployed ones: how a design is written, not what it means). */
async function upgradeDesigns(db: Db): Promise<void> {
  const old = await db
    .select({
      id: designVersions.id,
      formatVersion: designVersions.formatVersion,
      items: designVersions.items,
      session: designVersions.session,
      units: designVersions.units,
    })
    .from(designVersions)
    .where(lt(designVersions.formatVersion, DESIGN_FORMAT_VERSION));
  for (const row of old) {
    const written = { items: row.items as unknown[], session: row.session, units: row.units };
    const design = upgradeDesign(written, row.formatVersion);
    await db
      .update(designVersions)
      .set({
        items: design.items,
        session: design.session ?? {},
        units: design.units as typeof row.units,
        formatVersion: DESIGN_FORMAT_VERSION,
      })
      .where(eq(designVersions.id, row.id));
  }
}
