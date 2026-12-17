import { z } from "zod";
import { IdSchema } from "./common.js";
import { StudyKindSchema } from "./studyKind.js";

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

/** Which units a loop checks: `test_set`'s practice or check units. */
const TestType = z.enum(["practice", "check"]);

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
  /** A unit field's type doesn't fit how the design uses it (contracts `fieldTypeMisfits`). */
  field_type_unfit: {
    field: z.string(),
    type: z.string(),
    use: z.enum(["options", "span", "image", "audio", "video"]),
  },
  /** Coders code their own units, but there is no `coder_set` column. */
  no_coder_set: {},
  /** The study's way of getting units doesn't fit who its coders are (the Coders page). */
  distribution_invalid: { problems: Names },
  /** The Coders page isn't set up: coders get units the kind's default way (`defaultDistribution`). */
  coders_not_set_up: { kind: StudyKindSchema },
  /** A team's coders sign in, and these coders with units are linked to no login yet (their claim link). */
  coders_without_account: { count: Count },
  /** The design reads coders' groups (`$coder.groups.<set>`) in group sets the units don't have. */
  groups_unknown: { sets: Names },
  /** A team has group sets, or a design that reads coders' groups: a team's coders have no groups. */
  groups_in_team: { sets: Names },
  /** A loop shows a part no unit has (`column`: whether there is a `part_set` column at all). */
  loop_part_empty: { loop: z.string(), part: z.string(), column: z.boolean() },
  /** A part of `part_set` no loop shows. */
  part_not_shown: { part: z.string() },
  /** Units no coder gets: not test units, and outside a way units are given out (`by`). */
  units_unassigned: { count: Count, by: z.array(z.enum(["coder", "part"])) },
  /** A loop checks practice or check units, and has none. */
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
  /** Right-answer columns the design also shows or uses in the browser: coders get them with every unit. */
  answers_shown: { columns: Names },
  /** A loop coders worked in is no longer in the design. */
  loop_removed: { loop: z.string(), id: z.string(), coders: Count, codings: Count },
  /** A loop gained questions: finished unit codings reopen. */
  loop_reopens: { loop: z.string(), id: z.string(), questions: Names, codings: Count },
  /** End items send coders on with a return link setting that has no URL. */
  redirect_unset: { setting: z.string() },
  /** A return link uses the participant id (`$session.participant_id`), and the study's link carries none (a team, or a crowd without one). */
  participant_id_unset: {},
} satisfies Record<string, z.ZodRawShape>;

export type DeployIssueCode = keyof typeof PARAMS;

/** Errors keep a deploy from happening; the rest are warnings. */
const ERRORS: ReadonlySet<DeployIssueCode> = new Set<DeployIssueCode>([
  "design_invalid",
  "undeclared_fields",
  "no_coder_set",
  "distribution_invalid",
  "groups_unknown",
  "groups_in_team",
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

/** A field whose type doesn't fit its use, and what it needs. */
function fieldTypeUnfitText({ field, type, use }: DeployIssueOf<"field_type_unfit">["params"]): string {
  const fix = "Change its type (Units, Fields) or the design.";
  if (use === "options")
    return `A question takes options from unit field '${field}', which is ${type}: options come from a list field. ${fix}`;
  if (use === "span")
    return `A span question selects text in unit field '${field}', which is ${type}: spans are selected in text. ${fix}`;
  return `The design shows unit field '${field}' as ${use} (::${use}), but it is ${type}: that needs links, in a field of type ${use} or text. ${fix}`;
}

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
    case "field_type_unfit":
      return fieldTypeUnfitText(issue.params);
    case "no_coder_set":
      return "Each coder codes their own units, but the units have no coder_set column yet, which says who codes which units: make one.";
    case "distribution_invalid":
      return `How coders get units (the Coders page): ${issue.params.problems.join("; ")}.`;
    case "coders_not_set_up":
      return issue.params.kind === "team"
        ? "The Coders page isn't set up yet: coders get the units you assign them."
        : "The Coders page isn't set up yet: everyone codes all units.";
    case "coders_without_account": {
      const n = issue.params.count;
      return `${plural(n, "coder isn't", "coders aren't")} linked to an account yet: they can code once they've used their claim link (Coders, Copy claim link).`;
    }
    case "groups_unknown":
      return `The design reads coders' groups in ${quoted(issue.params.sets)} ($coder.groups), but the units have no such group set: assign groups on the Coders page, or change the design.`;
    case "groups_in_team":
      return `A team's coders have no groups: delete the group sets ${quoted(issue.params.sets)} on the Units page, and take $coder.groups out of the design.`;
    case "loop_part_empty":
      return issue.params.column
        ? `Unit block '${issue.params.loop}' shows part '${issue.params.part}', but no unit has it in part_set: it gets no units.`
        : `Unit block '${issue.params.loop}' shows part '${issue.params.part}', but the units have no part_set column yet: it gets no units.`;
    case "part_not_shown":
      return `Part '${issue.params.part}' isn't shown by any unit block.`;
    case "units_unassigned": {
      const n = issue.params.count;
      const part = issue.params.by.includes("part");
      return `${plural(n, "unit is", "units are")} in no ${or(issue.params.by)} set${part ? " a unit block shows" : ""} and ${n === 1 ? "isn't a test unit" : "aren't test units"}: no coder gets ${n === 1 ? "it" : "them"}.`;
    }
    case "test_units_missing":
      return `Unit block '${issue.params.loop}': it checks ${issue.params.type} units, but there are none (test_set '${issue.params.type}').`;
    case "answer_keys_unfit":
      return `Unit block '${issue.params.loop}': ${plural(issue.params.count, "unit has an answer", "units have answers")} in ${issue.params.column} that ${issue.params.count === 1 ? "doesn't" : "don't"} fit '${issue.params.question}': ${issue.params.count === 1 ? "it" : "those"} can never be right.`;
    case "answer_keys_missing": {
      const { loop, type, column, question, count } = issue.params;
      return `Unit block '${loop}': ${plural(count, `${type} unit has`, `${type} units have`)} no right answer for '${question}' in column ${column}${type === "check" ? ": they aren't checked" : ": no feedback on them"}.`;
    }
    case "answers_shown":
      return `The right answers in ${issue.params.columns.join(", ")} are also shown or used in the unit blocks: coders get them with every unit. Show another column instead.`;
    case "loop_removed": {
      const { loop, id, coders, codings } = issue.params;
      return `Unit block '${loop}' (${id}) is not in the design: ${plural(coders, "coder")} reached it (${plural(codings, "finished unit coding")}). Their answers are kept, but coders don't get this unit block. To continue it, put it back with its id.`;
    }
    case "loop_reopens": {
      const { loop, questions, codings } = issue.params;
      return `Unit block '${loop}' gained questions (${questions.join(", ")}): ${plural(codings, "finished unit coding")} will be unfinished again, and coders get these units back to answer the new questions.`;
    }
    case "redirect_unset":
      return `“End here” sends coders on with the setting '${issue.params.setting}', which has no URL yet: set it in the study's Settings.`;
    case "participant_id_unset":
      return "A return link uses the participant id ($session.participant_id), but the study's link carries none: it stays empty. Use individual links with a participant id (the Coders page), or take it out of the return link.";
  }
}

/** Errors as one message (e.g. a refused deploy's `error`). */
export const deployIssuesText = (issues: DeployIssue[]) => issues.map(deployIssueText).join(" ");
