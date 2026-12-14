import { CLIENT_VERSION } from "../version.js";
import {
  PUBLIC_JOIN,
  ownUnitsProblem,
  loopTitle,
  innerItems,
  unitLoops,
  DesignItemsSchema,
  type DesignItem,
  DEFAULT_NEW_UNITS_MESSAGE,
  DEFAULT_REOPEN_MINUTES,
  DEFAULT_DISTRIBUTION,
  distributionDivide,
  oneWay,
  deployIssue,
  type DeployIssue,
  type DeploymentChanges,
  type DeploymentResponse,
  type DeploymentVersion,
  type Via,
  type DeploymentWrite,
  type PendingChanges,
} from "@annotinder/contracts";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import {
  coderSessions,
  coders,
  deployments,
  deploymentVersions as deploymentVersionsTable,
  unitCodings,
  designVersions,
  studies,
  users,
  apiKeys,
  oauthClients,
} from "../db/schema/index.js";
import { designVersionItems, itemsValid, toDesignVersion, type DesignVersionRow } from "./designVersions.js";
import { HttpError } from "./http.js";
import { sha256Hex } from "./crypto.js";
import { listFinished } from "./finished.js";
import type { DeploymentSpec } from "../runtime/types.js";
import { runtimeSets } from "./sets.js";
import { anyUnitChanges, deployDraftUnits, unitChanges } from "./units.js";
import { applyCoderChoices } from "./coderChanges.js";
import { draftDistribution, sameDistribution } from "./distribution.js";
import { draftJoin, sameJoin } from "./join.js";

/** A study's deployment row, if it is deployed. */
export async function deploymentRow(db: Db, studyId: number) {
  const [row] = await db.select().from(deployments).where(eq(deployments.studyId, studyId));
  return row;
}

export async function getDeployment(db: Db, studyId: number): Promise<DeploymentResponse | null> {
  const row = await deploymentRow(db, studyId);
  if (!row) return null;
  return {
    studyId: row.studyId,
    designVersionId: row.designVersionId,
    active: row.active,
    newUnitsMessage: row.newUnitsMessage,
    version: row.version,
    updated: row.updated,
  };
}

/** A design version of a study (the latest if `id` is undefined). */
async function designVersion(db: Db, studyId: number, id?: number) {
  const [row] = await db
    .select()
    .from(designVersions)
    .where(and(eq(designVersions.studyId, studyId), id === undefined ? undefined : eq(designVersions.id, id)))
    .orderBy(desc(designVersions.id))
    .limit(1);
  return row;
}

/** Who deploys, and how (recorded with each deployment version). */
export interface Deployer {
  userId: number | null;
  via: Via | null;
  keyId: number | null;
}

/**
 * Deploys: a design version, with the draft units and sets (`units`, always on
 * the first deploy) or the deployed ones, the draft distribution (which
 * units new coders get) and the draft way of joining. A new deployment
 * version when the design version, the units, the distribution or the way
 * of joining change (docs/architecture.md §8.4), recorded with what
 * changed. The coders who are in get what was answered about them
 * (shared/coderChanges.ts); at the first deploy every coder gets the one
 * way deployed (in a Mixed study they keep the way they were given). Freezes the design version. What it warns about is planned
 * before (shared/deployPlan.ts).
 */
export async function putDeployment(
  db: Db,
  studyId: number,
  body: DeploymentWrite,
  who: Deployer,
): Promise<DeploymentResponse> {
  const previous = await deploymentRow(db, studyId);
  const units = !previous || body.units ? await unitChanges(db, studyId) : null;
  const newUnits = units !== null && (!previous || anyUnitChanges(units));
  const distribution = await draftDistribution(db, studyId);
  const join = await draftJoin(db, studyId);
  const changes: DeploymentChanges = {
    design: previous?.designVersionId !== body.designVersionId,
    units: newUnits ? units : null,
    distribution: !previous || !sameDistribution(previous.distribution, distribution),
    join: !previous || !sameJoin(previous.join, join),
  };
  const changed = changes.design || changes.units !== null || changes.distribution || changes.join;
  const version = !previous ? 1 : previous.version + (changed ? 1 : 0);
  // The units of this version: new versions of changed units, the draft's sets
  if (newUnits) await deployDraftUnits(db, studyId, version);
  // The coders who are in, while the deployment still says what they came from; before the first deploy nobody is
  // in: every coder gets the one way
  const one = oneWay(distribution);
  if (previous) await applyCoderChoices(db, studyId, join);
  else if (one) await db.update(coders).set({ distribution: one }).where(eq(coders.studyId, studyId));
  const deployment = {
    designVersionId: body.designVersionId,
    active: body.active,
    version,
    distribution,
    join,
    // The numbers of the last divided distribution stay: coders who still get units that way draw with them
    divide: distributionDivide(distribution) ?? previous?.divide ?? null,
    // Left out: kept (the first deploy: the default)
    newUnitsMessage:
      body.newUnitsMessage !== undefined
        ? body.newUnitsMessage
        : previous
          ? previous.newUnitsMessage
          : DEFAULT_NEW_UNITS_MESSAGE,
    updated: sql`now()`,
  };
  await db
    .insert(deployments)
    .values({ studyId, ...deployment })
    .onConflictDoUpdate({ target: deployments.studyId, set: deployment });
  if (!previous || changed) {
    await db.insert(deploymentVersionsTable).values({
      studyId,
      version,
      designVersionId: body.designVersionId,
      changes,
      clientRelease: CLIENT_VERSION.release,
      clientCommit: CLIENT_VERSION.commit,
      deployedBy: who.userId,
      deployedVia: who.via,
      apiKeyId: who.keyId,
    });
  }
  await db
    .update(designVersions)
    .set({ immutable: true })
    .where(and(eq(designVersions.studyId, studyId), eq(designVersions.id, body.designVersionId)));
  return (await getDeployment(db, studyId))!;
}

/** What deploying the drafts would change: the units, the latest design version if it isn't deployed, the distribution and how coders join. */
export async function pendingChanges(db: Db, studyId: number): Promise<PendingChanges> {
  const deployed = await deploymentRow(db, studyId);
  const latest = await designVersion(db, studyId);
  return {
    units: await unitChanges(db, studyId),
    designVersionId: latest && latest.id !== deployed?.designVersionId ? latest.id : null,
    distribution: !deployed || !sameDistribution(deployed.distribution, await draftDistribution(db, studyId)),
    join: !deployed || !sameJoin(deployed.join, await draftJoin(db, studyId)),
  };
}

/** The deployed versions, newest first, with who deployed them (an API key: its assistant, else its label). */
export async function deploymentVersions(db: Db, studyId: number): Promise<DeploymentVersion[]> {
  const rows = await db
    .select({
      row: deploymentVersionsTable,
      email: users.email,
      assistant: oauthClients.name,
      keyLabel: apiKeys.label,
    })
    .from(deploymentVersionsTable)
    .leftJoin(users, eq(users.id, deploymentVersionsTable.deployedBy))
    .leftJoin(apiKeys, eq(apiKeys.id, deploymentVersionsTable.apiKeyId))
    .leftJoin(oauthClients, eq(oauthClients.clientId, apiKeys.clientId))
    .where(eq(deploymentVersionsTable.studyId, studyId))
    .orderBy(desc(deploymentVersionsTable.version));
  return rows.map(({ row: r, email, assistant, keyLabel }) => ({
    version: r.version,
    designVersionId: r.designVersionId,
    changes: r.changes,
    client: { release: r.clientRelease, commit: r.clientCommit },
    deployedBy: email,
    deployedVia: r.deployedVia,
    keyName: assistant ?? keyLabel,
    created: r.created,
  }));
}

/** A unit loop of a stored design version: its id, how people call it (contracts `loopTitle`), and its questions. */
export interface LoopQuestions {
  loop: string;
  title: string;
  /** The names of the loop's questions (also those inside branches). */
  variables: string[];
}

/** The unit loops of a stored design version, in design order (none if the version doesn't parse). */
export async function loopQuestions(db: Db, studyId: number, designVersionId: number): Promise<LoopQuestions[]> {
  const row = await designVersion(db, studyId, designVersionId);
  const parsed = row ? DesignItemsSchema.safeParse(designVersionItems(row)) : null;
  if (!parsed?.success) return [];
  const questions = (items: DesignItem[]): string[] =>
    items.flatMap((i) => (i.type === "branch" ? questions(innerItems(i)) : "variable" in i ? [i.name] : []));
  return unitLoops(parsed.data).map(({ key, loop }) => ({
    loop: key,
    title: loopTitle(loop),
    variables: questions(loop.children as DesignItem[]),
  }));
}

/**
 * What changing the design version does to coders' work, as warnings: a loop
 * that gained questions (finished units reopen), and a loop that is gone
 * while coders worked in it.
 */
export async function designChangeWarnings(
  db: Db,
  studyId: number,
  previousDesignVersionId: number,
  designVersionId: number,
): Promise<DeployIssue[]> {
  if (previousDesignVersionId === designVersionId) return [];
  const before = await loopQuestions(db, studyId, previousDesignVersionId);
  const after = await loopQuestions(db, studyId, designVersionId);
  return [
    ...(await removedLoopWarnings(db, studyId, before, after)),
    ...(await reopenWarnings(db, studyId, before, after)),
  ];
}

/** For each loop of the previous version that the new one doesn't have, while coders worked in it: a warning. */
async function removedLoopWarnings(
  db: Db,
  studyId: number,
  before: LoopQuestions[],
  after: LoopQuestions[],
): Promise<DeployIssue[]> {
  const warnings: DeployIssue[] = [];
  for (const removed of before.filter((b) => !after.some((a) => a.loop === b.loop))) {
    const [worked] = await db
      .select({
        coders: sql<number>`count(DISTINCT ${unitCodings.sessionId})::int`,
        units: sql<number>`count(*)::int`,
      })
      .from(unitCodings)
      .where(and(eq(unitCodings.studyId, studyId), eq(unitCodings.loopKey, removed.loop)));
    const reached = await db.$count(
      coderSessions,
      and(eq(coderSessions.studyId, studyId), sql`${coderSessions.assignments} ? ${removed.loop}`),
    );
    if (reached === 0 && !worked?.units) continue;
    warnings.push(
      deployIssue("loop_removed", {
        loop: removed.title,
        id: removed.loop,
        coders: reached,
        codings: worked?.units ?? 0,
      }),
    );
  }
  return warnings;
}

/** For each loop that gained questions while coders had finished units in it: a warning (those units reopen). */
async function reopenWarnings(
  db: Db,
  studyId: number,
  before: LoopQuestions[],
  after: LoopQuestions[],
): Promise<DeployIssue[]> {
  const warnings: DeployIssue[] = [];
  for (const { loop, title, variables } of after) {
    const previous = before.find((b) => b.loop === loop)?.variables;
    if (!previous) continue;
    const added = variables.filter((v) => !previous.includes(v));
    if (added.length === 0) continue;
    const finished = (await listFinished(db, studyId, { loops: [{ level: "unit", loop, variables: previous }] }))
      .length;
    if (finished > 0)
      warnings.push(deployIssue("loop_reopens", { loop: title, id: loop, questions: added, codings: finished }));
  }
  return warnings;
}

/** Everything the runtime needs to run a deployed study. */
export async function getDeploymentSpec(db: Db, studyId: number): Promise<DeploymentSpec | null> {
  const deployment = await deploymentRow(db, studyId);
  if (!deployment) return null;
  const versionRow = await designVersion(db, studyId, deployment.designVersionId);
  if (!versionRow) return null;
  return buildSpec(db, studyId, versionRow, {
    version: deployment.version,
    active: deployment.active,
    annotationEpoch: deployment.annotationEpoch,
    liveUnits: true,
    newUnitsMessage: deployment.newUnitsMessage,
    distribution: deployment.distribution,
    divide: deployment.divide,
    join: deployment.join ?? PUBLIC_JOIN,
  });
}

/**
 * The spec for previewing: the study's latest design version, deployed or not,
 * always active, with the draft settings. Its `version` is derived from the
 * content, so the preview picks up every edit.
 */
export async function getPreviewSpec(db: Db, studyId: number): Promise<DeploymentSpec | null> {
  const versionRow = await designVersion(db, studyId);
  if (!versionRow) return null;
  const join = await draftJoin(db, studyId);
  if (!itemsValid(designVersionItems(versionRow), join))
    throw new HttpError(409, "The latest design version has issues: fix them to preview it", "design_invalid");
  // A set per coder where the way of joining can't have one (yet): the preview shows all units
  const draft = await draftDistribution(db, studyId);
  const distribution = draft.mode === "own" && ownUnitsProblem(join ?? PUBLIC_JOIN) ? DEFAULT_DISTRIBUTION : draft;
  // The drafts: the latest design version with the draft units and sets.
  const spec = await buildSpec(db, studyId, versionRow, {
    version: 1,
    active: true,
    annotationEpoch: 0,
    liveUnits: false,
    newUnitsMessage: null,
    distribution,
    divide: distributionDivide(distribution) ?? null,
    join: join ?? PUBLIC_JOIN,
  });
  const digest = sha256Hex(JSON.stringify([spec.design, spec.sets, spec.distribution, spec.join]));
  return { ...spec, version: (parseInt(digest.slice(0, 7), 16) % 2 ** 30) + 1 };
}

/** A deployment spec for a design version, with the study's settings and the deployed (`liveUnits`) or draft sets. */
async function buildSpec(
  db: Db,
  studyId: number,
  versionRow: DesignVersionRow,
  meta: Pick<
    DeploymentSpec,
    "version" | "active" | "annotationEpoch" | "liveUnits" | "newUnitsMessage" | "distribution" | "divide" | "join"
  >,
): Promise<DeploymentSpec> {
  const [study] = await db
    .select({
      reopenMinutes: studies.reopenMinutes,
      finishMinutes: studies.finishMinutes,
      finishBy: studies.finishBy,
      redirectUrls: studies.redirectUrls,
    })
    .from(studies)
    .where(eq(studies.id, studyId));
  return {
    studyId,
    ...meta,
    reopenMinutes: study ? study.reopenMinutes : DEFAULT_REOPEN_MINUTES,
    finishMinutes: study?.finishMinutes ?? null,
    finishBy: study?.finishBy ?? null,
    redirectUrls: study?.redirectUrls ?? {},
    // The runtime works on the items with the session first
    design: { ...toDesignVersion(versionRow, meta.join), items: designVersionItems(versionRow) },
    sets: await runtimeSets(db, studyId, meta.liveUnits),
  };
}
