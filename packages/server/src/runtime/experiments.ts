import { type VariableValue, own, variableParams } from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";
import type { GroupedCoder, Store } from "./store.js";
import type { Coder } from "./types.js";
import { singleValue, valueOf, type LoopInfo } from "./designItems.js";
import { plainValues, type Deployed, type ExperimentVariable } from "./deployed.js";
import { assertOpen, pastDeadline } from "./sessionEnd.js";

// Experiments (random conditions): a coder's value, drawn once when they
// reach it; in a unit loop, a value per coder and unit, drawn when the
// coder gets the unit.

/**
 * The coder reached an experiment (a random variable): its value, assigned now if the
 * coder has none yet. A coder whose link carried the experiment's URL
 * parameter (`param`) has that value; anyone else is drawn (random;
 * balanced: the option the fewest coders who reached it and still take a place have, under a
 * lock; with `stratify`, only among coders with the same answers to those
 * questions, or session values). Where it came from is kept
 * (`condition_sources`: `link` or `drawn`). Once assigned it never changes. Coders who never reach it (screened out
 * before) don't count. A design variable: it selects no units.
 */
export async function assignCondition(d: Deployed, coder: Coder, name: string): Promise<VariableValue> {
  assertOpen(d, coder);
  const variable = d.randomVariables.find(([n]) => n === name)?.[1];
  if (!variable) throw new HttpError(404, `No experiment '${name}'`);
  const { options } = variable;
  const stored = own(await d.store.coderValues(coder.sessionId), name);
  if (stored) return stored.value;
  const fixed = fixedCondition(coder, name, variable, options);
  return drawUnderLock(d, coder, name, variable, options, fixed);
}

/**
 * A unit's answers with the loop's Random groups drawn (docs/architecture.md
 * §7, per unit): those the coder has no value for yet are drawn now, at
 * random by weight, and stored as answers on the unit (`assigned`: they
 * never change). Two requests at once draw once: the first write stays.
 */
export async function drawUnitConditions(
  d: Deployed,
  coder: Coder,
  info: LoopInfo,
  unit: { id: number; versionId: number },
  answers: Record<string, VariableValue>,
): Promise<Record<string, VariableValue>> {
  const missing = info.experiments.filter(([name]) => !Object.hasOwn(answers, name));
  if (missing.length === 0) return answers;
  await d.store.putAnnotation({
    unitId: unit.id,
    sessionId: coder.sessionId,
    variables: Object.fromEntries(missing.map(([name, v]) => [name, singleValue(drawWeighted(d, v.options))])),
    designVersionId: d.spec.design.id,
    unitVersionId: unit.versionId,
    assigned: true,
  });
  return d.store.unitAnswers(coder.sessionId, unit.id);
}

type ConditionOption = { value: string; weight?: number };

/**
 * The value that isn't drawn, if any: the one the link's URL parameter
 * gave, which must be a condition (409 otherwise). A session without the
 * parameter's value is drawn.
 */
function fixedCondition(
  coder: Coder,
  name: string,
  variable: ExperimentVariable,
  options: ConditionOption[],
): string | undefined {
  const given = variable.param === undefined ? undefined : own(coder.session, variable.param);
  if (given === undefined) return undefined;
  if (!options.some((o) => o.value === given))
    throw new HttpError(409, `Experiment '${name}': the link's ${variable.param} is not one of its conditions`);
  return given;
}

/**
 * Assigns the value under a lock, unless it was assigned meanwhile: `fixed`,
 * or a draw. A balanced draw counts the other coders, under the
 * experiment's lock; otherwise the coder's own lock: two requests of this
 * coder at once draw once (the first write wins).
 */
function drawUnderLock(
  d: Deployed,
  coder: Coder,
  name: string,
  variable: ExperimentVariable,
  options: ConditionOption[],
  fixed: string | undefined,
): Promise<VariableValue> {
  const balanced = variable.draw === "balanced" && fixed === undefined;
  const lock = balanced ? `balanced/${name}` : `condition/${name}/${coder.sessionId}`;
  return d.store.locked(lock, async (store) => {
    const mine = await store.coderValues(coder.sessionId);
    const again = own(mine, name);
    if (again) return again.value;
    const drawn = balanced
      ? await drawBalanced(d, store, coder, plainValues(mine), name, variable.stratify ?? [], options)
      : (fixed ?? drawWeighted(d, options));
    const value = singleValue(drawn);
    await store.setConditionSource(coder.sessionId, name, fixed !== undefined ? "link" : "drawn");
    await store.putCoderValues({
      sessionId: coder.sessionId,
      values: { [name]: value },
      assigned: true,
      designVersionId: d.spec.design.id,
    });
    return value;
  });
}

/**
 * A balanced draw (under the item's lock): the option the fewest coders
 * who reached the item and still take a place (`takesPlace`) have; with
 * `stratify`, counting only coders with the same answers to those
 * questions, values of those URL parameters (or `session.<name>` values).
 */
async function drawBalanced(
  d: Deployed,
  store: Store,
  coder: Coder,
  ownValues: Record<string, VariableValue>,
  name: string,
  stratify: string[],
  options: { value: string }[],
): Promise<string> {
  const params = new Set(variableParams(d.spec.design.items).map((p) => p.name));
  // A name among the session's values: a URL parameter, or `session.<name>`
  const sessionName = (s: string) =>
    s.startsWith("session.") ? s.slice("session.".length) : params.has(s) ? s : undefined;
  const stratum = (values: Record<string, VariableValue | undefined>, session: Record<string, string>) =>
    JSON.stringify(
      stratify.map((s) => {
        const key = sessionName(s);
        return key !== undefined ? (own(session, key) ?? null) : (valueOf(own(values, s)) ?? null);
      }),
    );
  const mine = stratum(ownValues, coder.session);
  const others = (await store.coderValuesOf([name, ...stratify.filter((s) => sessionName(s) === undefined)]))
    .filter((c) => takesPlace(d, c) && stratum(c.values, c.session) === mine)
    .map((c) => own(c.values, name));
  const counts = new Map<string, number>();
  for (const taken of others) {
    const v = valueOf(taken);
    if (v !== undefined) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return leastUsed(
    options.map((o) => o.value),
    (v) => counts.get(v) ?? 0,
    d.options.random,
  );
}

/**
 * Whether a coder who was drawn (or given groups) still takes a place: they are active or
 * completed the study. Blocked coders, coders who were screened out or
 * stopped, and coders whose time to finish ran out free their place.
 */
export function takesPlace(d: Deployed, c: GroupedCoder): boolean {
  if (c.blocked) return false;
  if (c.ended) return c.ended.outcome === "complete";
  return c.firstCompleted !== null || !pastDeadline(d, c);
}

function drawWeighted(d: Deployed, options: { value: string; weight?: number }[]): string {
  const total = options.reduce((n, o) => n + (o.weight ?? 1), 0);
  let r = d.options.random() * total;
  for (const o of options) {
    r -= o.weight ?? 1;
    if (r < 0) return o.value;
  }
  return options[options.length - 1].value;
}

/**
 * Balanced draws: the value the fewest sessions have, a tie broken at
 * random (so the first value isn't always the one that runs ahead when
 * sessions drop out). `random`: a number in [0, 1), as `Math.random`.
 */
export function leastUsed(values: readonly string[], count: (value: string) => number, random: () => number): string {
  if (values.length === 0) throw new Error("leastUsed needs at least one value");
  const counts = values.map(count);
  const fewest = Math.min(...counts);
  const tied = values.filter((_, i) => counts[i] === fewest);
  return tied[Math.min(tied.length - 1, Math.floor(random() * tied.length))]!;
}
