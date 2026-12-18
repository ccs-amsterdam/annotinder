import { z } from "zod";
import { DESIGN_FORMAT_VERSION } from "./format.js";
import { bothConditions, oppositeCondition, type Condition } from "./condition.js";
import { forEachItem } from "./walk.js";
import { SetNameSchema } from "../sets.js";
import { DistributionSchema, type Distribution } from "../distribution.js";
import type { StudyKind } from "../studyKind.js";
import { ParticipantParamSchema, type ParticipantParam } from "./session.js";

// Designs of an earlier format in the current one (`DESIGN_FORMAT_VERSION`):
// the one place designs are converted, for a design file, a recipe, the
// design API, and the database's own designs (server db/upgrade.ts, after
// its migrations). Only format 1 to 2 was also done in SQL, by server
// migrations/0002_release_0_10.sql (but for expert coders'
// `$session.coder`: their stored coders kept their id, the name).
//
// Format 1 (AnnoTinder 0.9) to 2, when coders got random ids:
// - the participant id's URL parameter is `participantParam` (was
//   `coderParam`); `$session.coder` is now the coder's random id: in a
//   crowd's design it (then the id from the link) becomes
//   `$session.participant_id`, in expert coders' (`mode: "coders"`; then
//   the id the researcher gave, usually a name) `$session.coder_name`;
// - `coder_name`, `participant_id`, `email` and `pseudonym` are built-in
//   session values now: a URL parameter, or an experiment that selects
//   units (its condition is a session value), with such a name gets
//   `_param` after it, and the references to it follow. A renamed URL
//   parameter keeps its key in links (`param`).

/** Session names that became built in with format 2. */
export const FORMAT_2_SESSION_NAMES: readonly string[] = ["coder_name", "participant_id", "email", "pseudonym"];

/** A design as it comes in: its items, session and unit fields, not validated yet. */
export interface WrittenDesign {
  items: unknown[];
  session?: unknown;
  units?: unknown;
}

/**
 * A design of format `formatVersion` (left out: the current one) in format
 * `to` (left out: the current one; a server's data step may read a design
 * as an earlier format had it).
 */
export function upgradeDesign<T extends WrittenDesign>(
  design: T,
  formatVersion = DESIGN_FORMAT_VERSION,
  to = DESIGN_FORMAT_VERSION,
): T {
  let upgraded = design;
  const step = (from: number, upgrade: (d: T) => T) => {
    if (formatVersion <= from && from < to) upgraded = upgrade(upgraded);
  };
  step(1, upgradeFormat1);
  step(2, upgradeFormat2);
  step(3, upgradeFormat3);
  step(4, upgradeFormat4);
  step(5, upgradeFormat5);
  // Format 6 to 7 adds stop items: nothing changes in a design (the study's "until coders agree" is the server's data step)
  step(7, upgradeFormat7);
  step(8, upgradeFormat8);
  step(9, upgradeFormat9);
  step(10, upgradeFormat10);
  step(11, upgradeFormat11);
  step(12, upgradeFormat12);
  step(13, upgradeFormat13);
  return upgraded;
}

/**
 * Format 13 to 14: "End here" goes only inside "If/else branch" (a
 * branch), and a stop item's scope defaults to the coder's group and every
 * unit block (were everyone and this unit block):
 * - an end item directly in a block with a condition (allowed before: it
 *   ended the session of the coders who got the block) is in a branch with
 *   that condition; one directly in a block without a condition stays, a
 *   design issue as before;
 * - a stop item spells out the old defaults it relied on (`for:
 *   "everyone"`, and but for me `blocks: "this"`), so it keeps its meaning.
 */
function upgradeFormat13<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  for (const block of copy.items) {
    if (!isObject(block) || !Array.isArray(block.children) || block.condition === undefined) continue;
    block.children = block.children.map((child) =>
      isObject(child) && child.type === "end"
        ? { type: "branch", condition: JSON.parse(JSON.stringify(block.condition)) as unknown, children: [child] }
        : child,
    );
  }
  forEachItem<Json>(copy.items, (item) => {
    if (item.type !== "stop") return;
    const scope = isObject(item.scope) ? item.scope : {};
    if (scope.for === undefined) scope.for = "everyone";
    if (scope.for !== "me" && scope.blocks === undefined) scope.blocks = "this";
    item.scope = scope;
  });
  return copy;
}

/**
 * Format 12 to 13: URL parameters are design variables, `$var.<name>` (one
 * namespace with questions and Random groups), no longer `$session.<name>`:
 * `$session.<name>` becomes `$var.<name>.value`, and a balanced draw's
 * groups name them without `session.`. A URL parameter named like an item
 * (in any capitals) gets `_param` after its name (keeping its key in links),
 * and the references to it follow. Coder details stay as they are.
 */
function upgradeFormat12<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  const session = isObject(copy.session) ? copy.session : undefined;
  const params = Array.isArray(session?.urlParams)
    ? session.urlParams.filter((p): p is Json => isObject(p) && typeof p.name === "string" && !p.coderDetail)
    : [];
  if (params.length === 0) return copy;
  const names = paramVariableNames(copy.items, params);
  const fromSession = (s: unknown) =>
    typeof s === "string" && s.startsWith("session.") ? names.get(s.slice("session.".length)) : undefined;
  forEachItem<Json>(copy.items, (item) => {
    const variable = isObject(item.variable) ? item.variable : undefined;
    if (variable?.type !== "experiment") return;
    if (typeof variable.param === "string") variable.param = names.get(variable.param) ?? variable.param;
    if (Array.isArray(variable.stratify)) variable.stratify = variable.stratify.map((s) => fromSession(s) ?? s);
  });
  const rewrite = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value).replace(/\$session\.([A-Za-z0-9_]+)/g, (ref, name: string) =>
        names.has(name) ? `$var.${names.get(name)}.value` : ref,
      ),
    ) as unknown;
  return {
    ...copy,
    items: rewrite(copy.items) as unknown[],
    ...(copy.session !== undefined ? { session: rewrite(copy.session) } : {}),
  };
}

/**
 * Format 12's URL parameters (design variables), old name -> name as a
 * design variable: renamed (in place) where an item has the name.
 */
function paramVariableNames(items: unknown[], params: Json[]): Map<string, string> {
  const itemNames = new Set<string>();
  forEachItem<Json>(items, (item) => {
    if (typeof item.name === "string") itemNames.add(item.name.toLowerCase());
  });
  const taken = new Set([...itemNames, ...params.map((p) => String(p.name).toLowerCase())]);
  const renames = new Map<string, string>();
  for (const param of params) {
    const name = param.name as string;
    let free = name;
    if (itemNames.has(name.toLowerCase())) {
      do free += "_param";
      while (taken.has(free.toLowerCase()));
      taken.add(free.toLowerCase());
      param.param ??= name;
      param.name = free;
    }
    renames.set(name, free);
  }
  return renames;
}

/** The unit field types of format 11 that were sets (their cells stored as sets, not data). */
const FORMAT_11_SET_TYPES: readonly unknown[] = ["set", "test_set", "group"];

/**
 * Format 11 to 12: sets are no unit fields. The fields of type `set`,
 * `test_set` and `group` (coder_set, part_set, test_set and group sets)
 * go; their sets stay as they are.
 */
function upgradeFormat11<T extends WrittenDesign>(design: T): T {
  if (!isObject(design.units) || !Array.isArray(design.units.fields)) return design;
  const fields = design.units.fields.filter((f) => !(isObject(f) && FORMAT_11_SET_TYPES.includes(f.type)));
  return { ...design, units: { ...design.units, fields } };
}

/**
 * Format 9 to 10: a stop item says for whom it stops the unit
 * (`scope.for`: everyone, group, me) instead of whose answers count
 * (`scope.groups`: all, own). Random groups can be in a unit block: nothing
 * changes for those.
 */
function upgradeFormat9<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  forEachItem<Json>(copy.items, (item) => {
    if (item.type !== "stop" || !isObject(item.scope)) return;
    const { groups, ...scope } = item.scope;
    if (groups === "own") scope.for = "group";
    if (Object.keys(scope).length > 0) item.scope = scope;
    else delete item.scope;
  });
  return copy;
}

/**
 * Format 10 to 11: gold units are check units (`units.gold` is
 * `units.check`, `goldCheck` is `checkAnswers`, and `$unit.test_set` is
 * "check" on them). A practice or check question names the column of its
 * right answer, `answer_<question>` as before; a practice question's
 * message is the unit's `feedback_<question>` (`practiceCheck` is
 * `practiceAnswers`; its own message stays the fallback).
 */
function upgradeFormat10<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  forEachItem<Json>(copy.items, (item) => {
    if (item.type !== "unit_loop" || !isObject(item.units)) return;
    const units = item.units;
    rename(units, "gold", "check");
    rename(units, "goldCheck", "checkAnswers");
    rename(units, "practiceCheck", "practiceAnswers");
    const named = (message: boolean) => (q: unknown) =>
      typeof q !== "string"
        ? q
        : { question: q, answer: `answer_${q}`, ...(message ? { message: `$unit.feedback_${q}` } : {}) };
    for (const [key, message] of [
      ["checkAnswers", false],
      ["practiceAnswers", true],
    ] as const) {
      const check = units[key];
      if (isObject(check) && Array.isArray(check.questions)) check.questions = check.questions.map(named(message));
    }
  });
  const rewrite = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value).replace(/(\$unit\.test_set\s*[!=]==?\s*)(\\"|')gold\2/g, "$1$2check$2"),
    ) as unknown;
  return { ...copy, items: rewrite(copy.items) as unknown[] };
}

/** Renames a key of an object (in place), if it has it. */
function rename(object: Json, from: string, to: string): void {
  if (!(from in object)) return;
  object[to] = object[from];
  delete object[from];
}

/**
 * Format 8 to 9: the coder's pseudo-ID is `$session.pseudo_id` (was
 * `$session.pseudonym`). A URL parameter named `pseudo_id` gets `_param`
 * after it (keeping its key in links), and the references to it follow.
 */
function upgradeFormat8<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  const renames = renameUrlParams(isObject(copy.session) ? copy.session : undefined, ["pseudo_id"]);
  renames.set("pseudonym", "pseudo_id");
  const rewrite = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value)
        .replace(/\$session\.([A-Za-z0-9_]+)/g, (ref, name: string) =>
          renames.has(name) ? `$session.${renames.get(name)}` : ref,
        )
        // A balanced draw's groups (`stratify`) name them without the `$`
        .replace(/"session\.([A-Za-z0-9_]+)"/g, (ref, name: string) =>
          renames.has(name) ? `"session.${renames.get(name)}"` : ref,
        ),
    ) as unknown;
  return {
    ...copy,
    items: rewrite(copy.items) as unknown[],
    ...(copy.session !== undefined ? { session: rewrite(copy.session) } : {}),
  };
}

/**
 * Format 7 to 8: Random groups that linked groups to condition sets (an
 * option's `units`) are group sets of the units (groups.ts): the item goes,
 * and the design's references to it read the coder's group,
 * `$var.<name>.` becomes `$coder.groups.<name>.`. The server's data step
 * `0012_group_sets` makes the group set of the item's name from the
 * condition sets, before this runs. Other Random groups lose nothing.
 */
function upgradeFormat7<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  const names = format7GroupSets(copy.items);
  if (names.length === 0) return copy;
  const dropped = dropItems(copy.items, (item) => item.type === "experiment" && names.includes(String(item.name)));
  const rewrite = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value).replace(/\$var\.([A-Za-z0-9_]+)\./g, (ref, name: string) =>
        names.includes(name) ? `$coder.groups.${name}.` : ref,
      ),
    ) as unknown;
  return {
    ...copy,
    items: rewrite(dropped) as unknown[],
    ...(copy.session !== undefined ? { session: rewrite(copy.session) } : {}),
  };
}

/**
 * The Random groups (by name) of a format 7 design that link groups to
 * condition sets, each with group -> condition set (format 8 makes each a
 * group set of its name).
 */
export function format7GroupSets(items: unknown[]): string[] {
  return [...format7ConditionLinks(items).keys()];
}

/** Per Random groups of a format 7 design that link groups to condition sets: its groups, each with its condition set (or none). */
export function format7ConditionLinks(items: unknown[]): Map<string, Map<string, string | null>> {
  const found = new Map<string, Map<string, string | null>>();
  forEachItem<Json>(items, (item) => {
    const variable = isObject(item.variable) ? item.variable : null;
    const options = Array.isArray(variable?.options) ? variable.options.filter(isObject) : [];
    if (item.type !== "experiment" || typeof item.name !== "string") return;
    if (!options.some((o) => typeof o.units === "string")) return;
    found.set(item.name, new Map(options.map((o) => [String(o.value), typeof o.units === "string" ? o.units : null])));
  });
  return found;
}

/** The items without those `drop` picks, at any depth; a coder block left empty goes too. */
function dropItems(items: unknown[], drop: (item: Json) => boolean): unknown[] {
  return items.flatMap((item) => {
    if (!isObject(item)) return [item];
    if (drop(item)) return [];
    const copy = { ...item };
    for (const key of ["children", "elseChildren"])
      if (Array.isArray(copy[key])) copy[key] = dropItems(copy[key] as unknown[], drop);
    const emptied = copy.type === "coder_block" && Array.isArray(item.children) && item.children.length > 0;
    return emptied && (copy.children as unknown[]).length === 0 ? [] : [copy];
  });
}

/**
 * Format 5 to 6: the design is a list of blocks. Coder items go into coder
 * blocks (each run of them one block, in order); a branch around unit loops
 * becomes the conditions of the blocks made of its items (with a loop's own
 * condition: both must hold), its else items blocks with the opposite
 * condition. Random groups that selected units (`selectsUnits`) link each
 * listed group to the condition set of its name (a group that had no
 * units is linked to a set without units: still none). Practice units
 * without a placement were spread (the default is before).
 *
 * Groups that selected units were the values of the units' `condition_set`
 * (listed groups gave weights): the server lists them from the study's
 * units first (its data step `0005_condition_groups`). Without units, only
 * listed groups stay; listing none is refused (`groupsNeedingUnits`).
 */
function upgradeFormat5<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  forEachItem<Json>(copy.items, (item) => {
    if (item.type === "experiment" && isObject(item.variable)) linkListedGroups(item.variable);
    if (item.type === "unit_loop") {
      const units = isObject(item.units) ? item.units : {};
      item.units = { ...units, practice: units.practice ?? "spread" };
    }
  });
  return { ...copy, items: intoBlocks(copy.items, undefined, undefined) };
}

/** A format 5 Random groups' variable without `selectsUnits`: each listed group linked to the condition set of its name. */
function linkListedGroups(variable: Json): void {
  const selects = variable.selectsUnits === true;
  delete variable.selectsUnits;
  if (!selects || !Array.isArray(variable.options)) return;
  variable.options = variable.options.map((o: unknown) =>
    isObject(o) && SetNameSchema.safeParse(o.value).success ? { ...o, units: o.value } : o,
  );
}

/**
 * Format 5's top-level items as blocks, under a condition (a branch's
 * around them; undefined: none) and with a label (the branch's) for the
 * coder blocks made of them.
 */
function intoBlocks(items: unknown[], condition: Condition | undefined, label: unknown): unknown[] {
  const blocks: unknown[] = [];
  let block: Json | null = null;
  for (const item of items) {
    const it = isObject(item) ? item : null;
    if (it?.type === "session") {
      blocks.push(it);
      block = null;
    } else if (it?.type === "unit_loop") {
      blocks.push(withCondition(it, condition));
      block = null;
    } else if (it?.type === "branch" && holdsLoop(it)) {
      const branchCondition = isCondition(it.condition) ? it.condition : undefined;
      const children = Array.isArray(it.children) ? it.children : [];
      const otherwise = Array.isArray(it.elseChildren) ? it.elseChildren : [];
      blocks.push(...intoBlocks(children, both(condition, branchCondition), it.label ?? label));
      const opposite = branchCondition && oppositeCondition(branchCondition);
      blocks.push(...intoBlocks(otherwise, both(condition, opposite), it.label ?? label));
      block = null;
    } else {
      if (!block) {
        block = { type: "coder_block", ...(label !== undefined ? { label } : {}), children: [] };
        if (condition) block.condition = condition;
        blocks.push(block);
      }
      (block.children as unknown[]).push(item);
    }
  }
  return blocks;
}

/** A loop with a condition around it: both must hold. */
function withCondition(loop: Json, condition: Condition | undefined): Json {
  const own = isCondition(loop.condition) ? loop.condition : undefined;
  const combined = both(condition, own);
  return combined ? { ...loop, condition: combined } : loop;
}

/** Both conditions (either may be absent). */
function both(a: Condition | undefined, b: Condition | undefined): Condition | undefined {
  return a && b ? bothConditions(a, b) : (a ?? b);
}

const isCondition = (value: unknown): value is Condition => isObject(value) && typeof value.script === "string";

/** Whether a format 5 branch holds a unit loop (also in a branch inside it). */
function holdsLoop(branch: Json): boolean {
  let found = false;
  forEachItem<Json>([branch], (item) => {
    if (item.type === "unit_loop") found = true;
    return item.type === "unit_loop" ? "skip" : undefined;
  });
  return found;
}

/**
 * The Random groups (by name) of a design of format `formatVersion` that
 * select units without listing their groups: their groups are the values
 * of the units' `condition_set`, so only a study with its units can be
 * upgraded (the server's data step lists them).
 */
export function groupsNeedingUnits(design: WrittenDesign, formatVersion: number): string[] {
  if (formatVersion >= 6) return [];
  const names: string[] = [];
  forEachItem<Json>(design.items, (item) => {
    const variable = isObject(item.variable) ? item.variable : null;
    if (item.type === "experiment" && variable?.selectsUnits === true && !Array.isArray(variable.options))
      names.push(String(item.name));
  });
  return names;
}

/** Why a design without its units can't be upgraded (`groupsNeedingUnits`). */
export function groupsNeedingUnitsMessage(names: readonly string[]): string {
  const which = names.map((n) => `'${n}'`).join(", ");
  return (
    `Random groups ${which} take their groups from the units' condition_set, and a design without units doesn't have them: ` +
    "import the study export (with its units) instead, or list the groups in the design first"
  );
}

/**
 * Format 4 to 5: a gold check's health ends the session with its own
 * message and redirect, copied from the end item it named (`end`); that end
 * item stays where it is.
 */
function upgradeFormat4<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  const ends = new Map<unknown, Json>();
  forEachItem<Json>(copy.items, (item) => {
    if (item.type === "end") ends.set(item.name, item);
  });
  forEachItem<Json>(copy.items, (item) => {
    const units = item.type === "unit_loop" && isObject(item.units) ? item.units : undefined;
    const health = units && isObject(units.goldCheck) ? units.goldCheck.health : undefined;
    if (!isObject(health) || !("end" in health)) return;
    const end = ends.get(health.end);
    delete health.end;
    for (const key of ["message", "redirectUrl", "redirectSetting"])
      if (end?.[key] !== undefined) health[key] = end[key];
  });
  return copy;
}

/**
 * Format 3 to 4: an experiment whose condition came from a URL parameter
 * (`draw: url_param`) is a balanced one that the parameter sets (a coder
 * without a value is drawn, where format 3 refused the link).
 */
function upgradeFormat3<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  forEachItem<Json>(copy.items, (item) => {
    const variable = item.variable;
    if (item.type === "experiment" && isObject(variable) && variable.draw === "url_param") variable.draw = "balanced";
  });
  return copy;
}

/**
 * Format 2 (AnnoTinder 0.10) to 3: the display setting `layouts` (fixed or
 * responsive) is gone: every design is laid out as a fixed one was. Who
 * codes (`session.invite`) is the study's, not the design's, and so is which
 * units a coder gets (the distribution): the invitation goes, and a loop's
 * `divide` and `sameAsPrevious` (`formatSettings` reads them as the study's
 * settings), but for its "until coders agree", which becomes a stop item at
 * the end of the loop (`untilStop`). An experiment's options are a value
 * and a weight.
 */
function upgradeFormat2<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  if (isObject(copy.session)) {
    const session = copy.session;
    if (isObject(session.display) && "layouts" in session.display)
      session.display = without(session.display, "layouts");
    delete session.invite;
  }
  forEachItem<Json>(copy.items, (item) => {
    if (item.type === "unit_loop" && isObject(item.units)) {
      const stop = untilStop(item.units.divide);
      if (stop && Array.isArray(item.children)) item.children = [...item.children, stop];
      item.units = without(without(item.units, "divide"), "sameAsPrevious");
    }
    const variable = item.variable;
    if (item.type === "experiment" && isObject(variable) && Array.isArray(variable.options))
      variable.options = variable.options.map((o: unknown) =>
        isObject(o) ? { value: o.value, ...(o.weight !== undefined ? { weight: o.weight } : {}) } : o,
      );
  });
  return copy;
}

/**
 * A format 2 loop's "until coders agree" (`divide.until`: `agree` coders gave
 * the same answer to the question `on`) as a stop item, with the reason
 * "agreed"; null without one.
 */
function untilStop(divide: unknown): Json | null {
  const until = isObject(divide) && isObject(divide.until) ? divide.until : null;
  if (!until || typeof until.on !== "string" || typeof until.agree !== "number") return null;
  return { type: "stop", reason: "agreed", when: [{ question: until.on, agree: until.agree }] };
}

/**
 * What a design of an older format said that are study settings now: who
 * the coders are (0.10's expert coders a team, its crowd a crowd), a
 * crowd's participant id (none where 0.10 had it optional: a single link)
 * and most coders, and the distribution.
 */
export interface FormatSettings {
  kind?: StudyKind;
  participantParam?: ParticipantParam;
  maxCoders?: number;
  distribution?: Distribution;
}

/** The study settings a design of an older format had (`FormatSettings`; null: none). */
export function formatSettings(design: WrittenDesign, formatVersion: number): FormatSettings | null {
  if (formatVersion >= 3) return null;
  const { session } = formatVersion < 2 ? upgradeFormat1(design) : design;
  const invite = isObject(session) && isObject(session.invite) ? session.invite : null;
  if (invite?.mode === "coders") return { kind: "team", distribution: { mode: "own" } };
  const distribution = formatDistribution(design);
  if (invite?.mode !== "crowd") return distribution ? { distribution } : null;
  // Individual links need the participant id: a link where 0.10 had it optional is a single link
  const given = isObject(invite.participantParam) ? invite.participantParam : {};
  const param =
    given.optional === true
      ? undefined
      : ParticipantParamSchema.safeParse({ param: given.param, pattern: given.pattern }).data;
  const most = z.number().int().positive().safeParse(invite.maxCoders);
  return {
    kind: "crowd",
    ...(param ? { participantParam: param } : {}),
    ...(most.success ? { maxCoders: most.data } : {}),
    ...(distribution ? { distribution } : {}),
  };
}

/**
 * A crowd's loop that divided units, as the study's distribution (a loop
 * with the previous loop's units didn't divide them again). Format 2's
 * `cover` (its default) is one window of all units; its `saturate` (units
 * closest to done first) is a window of one unit. Its "until coders agree"
 * is a stop item (`untilStop`): a unit needs at least the agreeing coders.
 */
function formatDistribution(design: WrittenDesign): Distribution | null {
  let divide: Json | undefined;
  forEachItem<Json>(design.items, (item) => {
    const units = item.type === "unit_loop" && isObject(item.units) ? item.units : undefined;
    if (!divide && units && isObject(units.divide) && units.sameAsPrevious !== true) divide = units.divide;
    if (item.type !== "branch") return "skip";
  });
  if (!divide) return null;
  const { until, priority, ...rest } = divide;
  const upgraded = {
    mode: "divided",
    divide: {
      ...rest,
      ...(priority === "saturate" ? { batchSize: 1 } : {}),
      ...(isObject(until)
        ? { codersPerUnit: { min: until.agree, ...(isObject(rest.codersPerUnit) ? rest.codersPerUnit : {}) } }
        : {}),
    },
  };
  const parsed = DistributionSchema.safeParse(upgraded);
  return parsed.success ? parsed.data : null;
}

/** An object without a key. */
function without(object: Json, key: string): Json {
  const copy = { ...object };
  delete copy[key];
  return copy;
}

/**
 * A written design (`DesignWrite`, a recipe's design) in the current format,
 * with `formatVersion` set to it: for a schema's `z.preprocess`. Anything
 * that isn't such a design is left for the schema to refuse.
 */
export function upgradeWrittenDesign(raw: unknown, ctx?: z.core.$RefinementCtx): unknown {
  const written = raw as { formatVersion?: unknown; items?: unknown } | null;
  if (typeof written?.formatVersion !== "number" || written.formatVersion >= DESIGN_FORMAT_VERSION) return raw;
  if (!Array.isArray(written.items)) return raw;
  const needUnits = groupsNeedingUnits(written as WrittenDesign, written.formatVersion);
  if (needUnits.length > 0) {
    ctx?.addIssue({ code: "custom", path: ["items"], message: groupsNeedingUnitsMessage(needUnits), input: raw });
    return raw;
  }
  return { ...upgradeDesign(written as WrittenDesign, written.formatVersion), formatVersion: DESIGN_FORMAT_VERSION };
}

/** What format 1's `$session.coder` is now, by who codes: a crowd's participant id, an expert coder's name. */
const CODER_NOW: Record<string, string> = { crowd: "participant_id", coders: "coder_name" };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);

function upgradeFormat1<T extends WrittenDesign>(design: T): T {
  const copy = JSON.parse(JSON.stringify(design)) as T;
  const session = isObject(copy.session) ? copy.session : undefined;
  const invite = isObject(session?.invite) ? session.invite : undefined;
  if (invite && "coderParam" in invite) {
    invite.participantParam = invite.coderParam;
    delete invite.coderParam;
  }
  const sessionRenames = renameUrlParams(session, FORMAT_2_SESSION_NAMES);
  const experimentRenames = renameExperiments(copy.items, sessionRenames);
  for (const [from, to] of experimentRenames) sessionRenames.set(from, to);
  const coder = CODER_NOW[String(invite?.mode)];
  const rewrite = (value: unknown) =>
    JSON.parse(
      JSON.stringify(value)
        .replace(/\$session\.([A-Za-z0-9_]+)/g, (ref, name: string) =>
          sessionRenames.has(name)
            ? `$session.${sessionRenames.get(name)}`
            : coder && name === "coder"
              ? `$session.${coder}`
              : ref,
        )
        .replace(/\$var\.([A-Za-z0-9_]+)/g, (ref, name: string) =>
          experimentRenames.has(name) ? `$var.${experimentRenames.get(name)}` : ref,
        ),
    ) as unknown;
  return {
    ...copy,
    items: rewrite(copy.items) as unknown[],
    ...(copy.session !== undefined ? { session: rewrite(copy.session) } : {}),
  };
}

/** A free name for `name` taken by the format: `<name>_param` (more `_param` if that is taken too). */
function freeName(name: string, taken: Set<string>): string {
  let free = `${name}_param`;
  while (taken.has(free)) free += "_param";
  taken.add(free);
  return free;
}

/** Renames the URL parameters with a name now built in (`builtIn`; in place), keeping their key in links; old -> new. */
function renameUrlParams(session: Json | undefined, builtIn: readonly string[]): Map<string, string> {
  const renames = new Map<string, string>();
  const params = Array.isArray(session?.urlParams) ? session.urlParams.filter(isObject) : [];
  const taken = new Set(params.map((p) => p.name).filter((n): n is string => typeof n === "string"));
  for (const param of params) {
    const name = param.name;
    if (typeof name !== "string" || !builtIn.includes(name)) continue;
    param.name = freeName(name, taken);
    param.param ??= name;
    renames.set(name, param.name as string);
  }
  return renames;
}

/**
 * Renames experiments that select units with a name now built in (in
 * place), and points experiments drawn from a renamed URL parameter at its
 * new name; old -> new experiment names.
 */
function renameExperiments(items: unknown[], paramRenames: Map<string, string>): Map<string, string> {
  const renames = new Map<string, string>();
  const taken = new Set<string>(paramRenames.values());
  forEachItem<Json>(items, (item) => {
    if (typeof item.name === "string") taken.add(item.name);
  });
  forEachItem<Json>(items, (item) => {
    const variable = isObject(item.variable) ? item.variable : undefined;
    if (variable?.type === "experiment" && typeof variable.param === "string" && paramRenames.has(variable.param))
      variable.param = paramRenames.get(variable.param);
    const selects = item.type === "experiment" && isObject(variable) && variable.selectsUnits === true;
    if (!selects || typeof item.name !== "string" || !FORMAT_2_SESSION_NAMES.includes(item.name)) return;
    const name = renames.get(item.name) ?? freeName(item.name, taken);
    renames.set(item.name, name);
    item.name = name;
  });
  return renames;
}
