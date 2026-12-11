import { z } from "zod";
import { IdSchema } from "./common.js";

// What a deploy checks, as data (issue #22): errors keep a deploy from
// happening, warnings are for the researcher to know. Never names or texts
// from the units or the coders: `params` only holds what comes from the
// design and the set columns (loops, questions, columns, parts, conditions,
// counts), `coders` are coder ids (random, they say nothing about the
// person: docs/coder-identity.md) and `units` database ids (`units.id`),
// which only the researcher's own screens turn into names and texts.
// `deployIssueText` writes them as plain text.

const Count = z.number().int().nonnegative();
const Names = z.array(z.string());

/** Which units a loop checks: `test_set`'s practice or gold units. */
const TestType = z.enum(["practice", "gold"]);

const DesignIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  message: z.string(),
  warning: z.boolean().optional(),
});

/** Each code's params. */
const PARAMS = {
  /** The design has errors (contracts `deployErrors`), as design validation gives them. */
  design_invalid: { issues: z.array(DesignIssueSchema) },
  /** The design uses unit fields it doesn't declare. */
  undeclared_fields: { fields: Names },
  /** Coders code their own units, but there is no `coder_set` column. */
  no_coder_set: {},
  /** The study's distribution doesn't fit the design or its coders (contracts `distributionProblems`). */
  distribution_invalid: { problems: Names },
  /** Until coders agree: loops that draw units without an agreement question (contracts `loopsWithoutAgreement`). */
  agreement_missing: { loops: Names, agree: Count },
  /** Coders sign in, and these coders have no email address. */
  coders_without_email: { count: Count },
  /** An experiment selects units by `condition_set`, which isn't there. */
  no_condition_set: { experiment: z.string() },
  /** An experiment's conditions that `condition_set` has no units for: their coders get none. */
  conditions_without_units: { experiment: z.string(), conditions: Names },
  /** `condition_set`'s conditions a condition from a URL parameter can't be: no coder gets their units. */
  conditions_not_listed: { experiment: z.string(), conditions: Names },
  /** A loop shows a part no unit has (`column`: whether there is a `part_set` column at all). */
  loop_part_empty: { loop: z.string(), part: z.string(), column: z.boolean() },
  /** A part of `part_set` no loop shows. */
  part_not_shown: { part: z.string() },
  /** Units no coder gets: not test units, and outside a way units are given out (`by`). */
  units_unassigned: { count: Count, by: z.array(z.enum(["coder", "condition", "part"])) },
  /** A loop checks practice or gold units, and has none. */
  test_units_missing: { loop: z.string(), type: TestType },
  /** Test units whose right answer for a question can never be right. */
  answer_keys_unfit: { loop: z.string(), column: z.string(), question: z.string(), count: Count },
  /** Test units without a right answer for a question. */
  answer_keys_missing: {
    loop: z.string(),
    type: TestType,
    column: z.string(),
    question: z.string(),
    count: Count,
  },
  /** A loop coders worked in is no longer in the design. */
  loop_removed: { loop: z.string(), id: z.string(), coders: Count, codings: Count },
  /** A loop gained questions: finished unit codings reopen. */
  loop_reopens: { loop: z.string(), id: z.string(), questions: Names, codings: Count },
  /** End items send coders on with a return link setting that has no URL. */
  redirect_unset: { setting: z.string() },
  /** A return link uses the participant id (`$session.participant_id`), and the link coders join by carries none. */
  participant_id_unset: {},
} satisfies Record<string, z.ZodRawShape>;

export type DeployIssueCode = keyof typeof PARAMS;

/** Errors keep a deploy from happening; the rest are warnings. */
const ERRORS: ReadonlySet<DeployIssueCode> = new Set<DeployIssueCode>([
  "design_invalid",
  "undeclared_fields",
  "no_coder_set",
  "distribution_invalid",
  "coders_without_email",
  "no_condition_set",
]);

const variant = <C extends DeployIssueCode>(code: C) =>
  z.object({
    code: z.literal(code),
    severity: z.enum(["error", "warning"]),
    params: z.object(PARAMS[code]),
    /** The coders it is about (their coder ids). */
    coders: z.array(z.string()).optional(),
    /** The units it is about (`units.id`), at most `MAX_ISSUE_UNITS`. */
    units: z.array(IdSchema).optional(),
  });

const CODES = Object.keys(PARAMS) as DeployIssueCode[];

type Variants = { [C in DeployIssueCode]: ReturnType<typeof variant<C>> }[DeployIssueCode];

export const DeployIssueSchema = z.discriminatedUnion(
  "code",
  CODES.map(variant) as unknown as [Variants, ...Variants[]],
);

export type DeployIssue = z.infer<typeof DeployIssueSchema>;
export type DeployIssueOf<C extends DeployIssueCode> = Extract<DeployIssue, { code: C }>;

/** At most this many unit ids in an issue (its `count` says how many there are). */
export const MAX_ISSUE_UNITS = 1000;

/** An issue, with its severity. */
export function deployIssue<C extends DeployIssueCode>(
  code: C,
  params: DeployIssueOf<C>["params"],
  about: { coders?: string[]; units?: number[] } = {},
): DeployIssue {
  return {
    code,
    severity: ERRORS.has(code) ? "error" : "warning",
    params,
    ...(about.coders ? { coders: about.coders } : {}),
    ...(about.units ? { units: about.units.slice(0, MAX_ISSUE_UNITS) } : {}),
  } as DeployIssue;
}

/** Issues, as errors and warnings. */
export function splitIssues(issues: DeployIssue[]): { errors: DeployIssue[]; warnings: DeployIssue[] } {
  return {
    errors: issues.filter((i) => i.severity === "error"),
    warnings: issues.filter((i) => i.severity === "warning"),
  };
}

const quoted = (values: string[]) => values.map((v) => `'${v}'`).join(", ");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const or = (words: string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} or ${words.at(-1)}` : (words[0] ?? "");

/** An issue as plain text (no coders, no unit ids: those are in `coders` and `units`). */
export function deployIssueText(issue: DeployIssue): string {
  switch (issue.code) {
    case "design_invalid": {
      const n = issue.params.issues.length;
      return `The design has ${plural(n, "problem")}: fix ${n === 1 ? "it" : "them"} before deploying (${issue.params.issues
        .slice(0, 3)
        .map((i) => i.message)
        .join("; ")}${n > 3 ? "; …" : ""}).`;
    }
    case "undeclared_fields":
      return `The design uses unit fields it doesn't declare: ${issue.params.fields.join(", ")}.`;
    case "no_coder_set":
      return "Each coder codes their own units, but the units have no coder_set column yet, which says who codes which units: make one.";
    case "distribution_invalid":
      return `Which units coders get (Coders page): ${issue.params.problems.join("; ")}.`;
    case "agreement_missing":
      return `Loop${issue.params.loops.length === 1 ? "" : "s"} ${quoted(issue.params.loops)} draw${issue.params.loops.length === 1 ? "s" : ""} units but ${issue.params.loops.length === 1 ? "has" : "have"} no question coders agree on: there a unit is done once ${issue.params.agree} coders coded it, agreeing or not.`;
    case "coders_without_email": {
      const n = issue.params.count;
      return `Coders sign in with their email address, but ${plural(n, "coder has", "coders have")} none. Give them an email address (Coders).`;
    }
    case "no_condition_set":
      return `Experiment '${issue.params.experiment}' selects units by condition_set, but the units have no condition_set column yet: make one.`;
    case "conditions_without_units":
      return `Experiment '${issue.params.experiment}': condition_set has no units for ${quoted(issue.params.conditions)}: coders in ${issue.params.conditions.length === 1 ? "that condition" : "those conditions"} get no units.`;
    case "conditions_not_listed":
      return `Experiment '${issue.params.experiment}' takes its condition from a URL parameter, which can't be ${quoted(issue.params.conditions)} of condition_set: no coder gets those units.`;
    case "loop_part_empty":
      return issue.params.column
        ? `Loop '${issue.params.loop}' shows part '${issue.params.part}', but no unit has it in part_set: it gets no units.`
        : `Loop '${issue.params.loop}' shows part '${issue.params.part}', but the units have no part_set column yet: it gets no units.`;
    case "part_not_shown":
      return `Part '${issue.params.part}' isn't shown by any loop.`;
    case "units_unassigned": {
      const n = issue.params.count;
      const part = issue.params.by.includes("part");
      return `${plural(n, "unit is", "units are")} in no ${or(issue.params.by)} set${part ? " a loop shows" : ""} and ${n === 1 ? "isn't a test unit" : "aren't test units"}: no coder gets ${n === 1 ? "it" : "them"}.`;
    }
    case "test_units_missing":
      return `Loop '${issue.params.loop}': it checks ${issue.params.type} units, but it has none (test_set '${issue.params.type}').`;
    case "answer_keys_unfit":
      return `Loop '${issue.params.loop}': ${plural(issue.params.count, "unit has an answer", "units have answers")} in ${issue.params.column} that ${issue.params.count === 1 ? "doesn't" : "don't"} fit '${issue.params.question}': ${issue.params.count === 1 ? "it" : "those"} can never be right.`;
    case "answer_keys_missing": {
      const { loop, type, column, question, count } = issue.params;
      return `Loop '${loop}': ${plural(count, `${type} unit has`, `${type} units have`)} no right answer for '${question}' in column ${column}${type === "gold" ? ": they aren't checked" : ": no feedback on them"}.`;
    }
    case "loop_removed": {
      const { loop, id, coders, codings } = issue.params;
      return `Loop '${loop}' (${id}) is no longer in the design: ${plural(coders, "coder")} reached it (${plural(codings, "finished unit coding")}). Their answers are kept, but coders no longer get this loop. To continue it, put the loop back with its id.`;
    }
    case "loop_reopens": {
      const { loop, questions, codings } = issue.params;
      return `Loop '${loop}' gained questions (${questions.join(", ")}): ${plural(codings, "finished unit coding")} will be unfinished again, and coders get these units back to answer the new questions.`;
    }
    case "redirect_unset":
      return `End items send coders on with the setting '${issue.params.setting}', which has no URL yet: set it in the study's Settings.`;
    case "participant_id_unset":
      return "A return link uses the participant id ($session.participant_id), but coders don't join by a link that carries one: it stays empty. Let the link carry a participant id (Coders page), or take it out of the return link.";
  }
}

/** Errors as one message (e.g. a refused deploy's `error`). */
export const deployIssuesText = (issues: DeployIssue[]) => issues.map(deployIssueText).join(" ");
