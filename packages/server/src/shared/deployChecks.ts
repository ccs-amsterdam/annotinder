import {
  CODER_SET,
  CONDITION_SET,
  PART_SET,
  TEST_SET,
  answerColumn,
  answerKeyProblems,
  coderSetChecks,
  collectQuestions,
  deployIssue,
  forEachItem,
  joinParticipantParam,
  loopTitle,
  loopUnits,
  parseAnswerKey,
  own,
  selectsUnits,
  sessionItem,
  unitLoops,
  type DeployIssue,
  type DesignItem,
  type Distribution,
  type Join,
  type SetGroupResponse,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { listSetGroups } from "./sets.js";
import { signInCoders } from "./studyCoders.js";
import { servedUnits, unitIds } from "./units.js";

// Checks of a design about to be deployed against the units' columns with a
// role (docs/architecture.md §6), as deploy issues (contracts
// deployIssues.ts): errors keep the deploy from happening; warnings are
// shown with it. Coders by their coder ids and units by their database ids, never by name.

type Session = ReturnType<typeof sessionItem>;
type Experiment = Extract<DesignItem, { type: "experiment" }>;
/** A unit loop: its title and which units it shows. */
type Loop = { title: string; units: ReturnType<typeof loopUnits> };
/** A way units get to coders, and the units it reaches. */
type Selection = { label: "coder" | "condition" | "part"; units: Set<number> };

/** The units' columns with a role, to look up: a column's values, a value's units, every unit a column places. */
function columnsOf(groups: SetGroupResponse[]) {
  const sets = new Map(groups.map((g) => [g.name as string, g.sets]));
  return {
    valuesOf: (column: string) => (sets.get(column) ?? []).map((s) => s.name),
    unitsIn: (column: string, value: string) => (sets.get(column) ?? []).find((s) => s.name === value)?.unitIds ?? [],
    placed: (column: string) => new Set((sets.get(column) ?? []).flatMap((s) => s.unitIds)),
  };
}

/**
 * Checks of a design about to be deployed, with the distribution, against
 * the units' columns with a role and the way of joining, as deploy issues.
 * Errors: a set per coder without `coder_set`, coders with a set without
 * an email address; an experiment that selects units without
 * `condition_set`. Warnings: conditions without units, parts no loop shows and loop parts no unit has, units
 * no coder gets, test units a loop checks without them or without right
 * answers that fit, and a return link with a participant id the link
 * doesn't carry.
 */
export async function assignmentChecks(
  db: Db,
  studyId: number,
  items: DesignItem[],
  who: { join: Join; distribution: Distribution; redirectUrls?: Record<string, string> },
  live = false,
): Promise<DeployIssue[]> {
  const { join, distribution } = who;
  const columns = columnsOf(await listSetGroups(db, studyId, live));
  const session = sessionItem(items);
  const coders = columns.valuesOf(CODER_SET);
  const conditions = columns.valuesOf(CONDITION_SET);
  const parts = columns.valuesOf(PART_SET);
  const experiments = unitExperiments(items);
  const loops = unitLoops(items).map(({ loop }) => ({ title: loopTitle(loop), units: loopUnits(loop) }));

  const ownUnits = distribution.mode === "own";
  const issues = [
    ...(ownUnits ? ownUnitsChecks(coders, await signInCoders(db, studyId)) : []),
    ...experimentChecks(experiments, session, conditions),
    ...partChecks(loops, parts),
    ...participantIdChecks(items, join, who.redirectUrls ?? {}),
  ];

  // Units no coder gets: test units aside, those without a coder or condition, or a part a loop shows
  const selections: Selection[] = [];
  if (ownUnits && coders.length > 0) selections.push({ label: "coder", units: columns.placed(CODER_SET) });
  if (experiments.length > 0 && conditions.length > 0)
    selections.push({ label: "condition", units: columns.placed(CONDITION_SET) });
  if (everyLoopHasPart(loops) && parts.length > 0) {
    const shown = new Set(loops.flatMap((l) => columns.unitsIn(PART_SET, l.units.part!)));
    selections.push({ label: "part", units: shown });
  }
  if (selections.length > 0 && loops.length > 0) {
    const all = await unitIds(db, studyId, live);
    const warning = unassignedUnits(all, columns.placed(TEST_SET), selections);
    if (warning) issues.push(warning);
  }

  issues.push(...(await answerKeyWarnings(db, studyId, items, columns.unitsIn, columns.placed(PART_SET), live)));
  return issues;
}

/**
 * A set per coder needs a `coder_set` column, and its coders (`coders`:
 * the column's values) sign in: each needs an email address (contracts
 * `coderSetChecks`). `known`: the study's coders who sign in.
 */
function ownUnitsChecks(coders: string[], known: { coder: string; email: string | null }[]): DeployIssue[] {
  if (coders.length === 0) return [deployIssue("no_coder_set", {})];
  const byId = new Map(known.map((c) => [c.coder, c]));
  return coderSetChecks(
    coders.map((coder) => ({ coder, known: byId.has(coder), email: byId.get(coder)?.email ?? null })),
  );
}

/** A return link (an end's redirect) that uses `$session.participant_id` while the link coders join by carries none. */
function participantIdChecks(items: DesignItem[], join: Join, redirectUrls: Record<string, string>): DeployIssue[] {
  if (joinParticipantParam(join)) return [];
  type End = { redirectUrl?: unknown; redirectSetting?: unknown };
  const urlOf = (end: End | undefined) =>
    typeof end?.redirectSetting === "string" ? own(redirectUrls, end.redirectSetting) : end?.redirectUrl;
  let used = false;
  forEachItem<End & { type?: unknown; end?: End }>(items, (item) => {
    const url = urlOf(item.type === "end" ? item : item.type === "session" ? item.end : undefined);
    if (typeof url === "string" && url.includes("$session.participant_id")) used = true;
  });
  return used ? [deployIssue("participant_id_unset", {})] : [];
}

/** The experiments that select units (by `condition_set`). */
function unitExperiments(items: DesignItem[]): Experiment[] {
  const experiments: Experiment[] = [];
  forEachItem<DesignItem>(items, (it) => {
    if (selectsUnits(it) && it.type === "experiment") experiments.push(it);
    if (it.type !== "branch") return "skip";
  });
  return experiments;
}

/**
 * An experiment that selects units: its conditions against the units'
 * `condition_set`. Listed conditions without units are conditions too
 * (their coders get none).
 */
function experimentChecks(experiments: Experiment[], session: Session, conditions: string[]): DeployIssue[] {
  const issues: DeployIssue[] = [];
  for (const { name: experiment, variable } of experiments) {
    if (conditions.length === 0) {
      issues.push(deployIssue("no_condition_set", { experiment }));
      continue;
    }
    const param = variable.param ? session?.urlParams?.find((p) => p.name === variable.param) : undefined;
    const listed = variable.options?.map((o) => o.value) ?? param?.values?.map((v) => v.value) ?? [];
    const missing = listed.filter((v) => !conditions.includes(v));
    if (missing.length > 0) issues.push(deployIssue("conditions_without_units", { experiment, conditions: missing }));
  }
  return issues;
}

/** Every loop shows one part (a loop without a part shows them all). */
const everyLoopHasPart = (loops: Loop[]) => loops.length > 0 && loops.every((l) => l.units.part !== undefined);

/** Parts: every loop's part is in `part_set`, and every part is shown by a loop. */
function partChecks(loops: Loop[], parts: string[]): DeployIssue[] {
  const issues: DeployIssue[] = [];
  for (const { title, units } of loops)
    if (units.part !== undefined && !parts.includes(units.part))
      issues.push(deployIssue("loop_part_empty", { loop: title, part: units.part, column: parts.length > 0 }));
  if (everyLoopHasPart(loops))
    for (const part of parts)
      if (!loops.some((l) => l.units.part === part)) issues.push(deployIssue("part_not_shown", { part }));
  return issues;
}

/** The warning about units no coder gets: not a test unit, and outside one of the ways units are given out. Null if there are none. */
function unassignedUnits(all: number[], tests: ReadonlySet<number>, selections: Selection[]): DeployIssue | null {
  const none = all.filter((id) => !tests.has(id) && selections.some((s) => !s.units.has(id)));
  if (none.length === 0) return null;
  return deployIssue("units_unassigned", { count: none.length, by: selections.map((s) => s.label) }, { units: none });
}

/**
 * Warnings about the checks on practice and gold units the loops configure:
 * no such test units (in the loop's part), or right answers missing or not
 * fitting their question.
 */
async function answerKeyWarnings(
  db: Db,
  studyId: number,
  items: DesignItem[],
  unitsIn: (column: string, value: string) => number[],
  withPart: ReadonlySet<number>,
  live: boolean,
): Promise<DeployIssue[]> {
  const issues: DeployIssue[] = [];
  const { questions } = collectQuestions(items);
  for (const { loop } of unitLoops(items)) {
    const title = loopTitle(loop);
    const units = loopUnits(loop);
    // A test unit with a part is only in that part's loops
    const part = new Set(units.part === undefined ? [] : unitsIn(PART_SET, units.part));
    const inLoop = (ids: number[]) =>
      units.part === undefined ? ids : ids.filter((id) => part.has(id) || !withPart.has(id));
    for (const [type, check] of [
      ["practice", units.practice === "ignore" ? undefined : units.practiceCheck],
      ["gold", units.gold === "ignore" ? undefined : units.goldCheck],
    ] as ["practice" | "gold", { questions?: string[] } | undefined][]) {
      if (!check) continue;
      const ids = inLoop(unitsIn(TEST_SET, type));
      if (ids.length === 0) {
        issues.push(deployIssue("test_units_missing", { loop: title, type }));
        continue;
      }
      const rows = (await servedUnits(db, studyId, live, ids)).sort((a, b) => a.id - b.id);
      for (const question of check.questions ?? []) {
        const column = answerColumn(question);
        const empty = rows.filter((r) => parseAnswerKey(r.data[column]) === null);
        // Right answers that can never be right: not an option, not a number, a range without options in it
        const variable = questions.get(question) as Parameters<typeof answerKeyProblems>[1];
        const odd = rows.filter((r) => {
          const answer = parseAnswerKey(r.data[column]);
          return answer !== null && answerKeyProblems(answer, variable).length > 0;
        });
        if (odd.length > 0)
          issues.push(
            deployIssue(
              "answer_keys_unfit",
              { loop: title, column, question, count: odd.length },
              { units: odd.map((r) => r.id) },
            ),
          );
        if (empty.length > 0)
          issues.push(
            deployIssue(
              "answer_keys_missing",
              { loop: title, type, column, question, count: empty.length },
              { units: empty.map((r) => r.id) },
            ),
          );
      }
    }
  }
  return issues;
}
