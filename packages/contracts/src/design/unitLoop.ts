import { z } from "zod";
import { SafeNameSchema } from "../common.js";
import { SetNameSchema } from "../sets.js";
import { UNIT_FIELD_NAME } from "../unitFields.js";

// Which of a coder's units a unit_loop shows (docs/architecture.md §6.2).
// Which units a coder has is the study's distribution (contracts
// distribution.ts: all units, their own units, or divided), narrowed by a
// crowd's group sets (groups.ts). A loop only filters that
// list: one part of the study (`part`, a value of `part_set`), the coding
// units yes or no, and where the test units (`test_set`: overlap, practice,
// check) go (left out, before, after or spread throughout), with the right
// answers of practice and check units; and it may shuffle the order. The design
// refers to the columns' values by name; which units have them lives with
// the units, so a design can be shared and reproduced without revealing
// them.

/** The key for "every unit in the study" (the server's sets are keyed `column/set`, `setKey`). */
export const ALL_UNITS_SET = "__all__";

/**
 * The default rate of test units (placement `rate`, docs/architecture.md
 * §6.2): about one per `every` own units, at random (seeded per coder: a
 * reload gives the same order) but never more than 2 x `every` apart, so it
 * works without knowing how many units a coder gets (divided units).
 * Test units left when the coder's own units run out come at the end.
 */
export const DEFAULT_RATE = 10;

/**
 * Where a loop puts test units (`test_set`: overlap, practice, check) among
 * the coding units: left out (`ignore`), `before` or `after` them, or
 * `spread` evenly throughout them (with divided units without a maximum of
 * units per coder: about one in ten, at random). A test unit with a part
 * (`part_set`) is only in the loops of that part; without one, in every loop.
 */
export const PlacementSchema = z.enum(["ignore", "before", "after", "spread"]);
export type Placement = z.infer<typeof PlacementSchema>;

/** Where test units go when a loop doesn't say: practice before the coding units, the others spread throughout. */
export const DEFAULT_PLACEMENT: Record<"overlap" | "practice" | "check", Placement> = {
  overlap: "spread",
  practice: "before",
  check: "spread",
};

/** A unit column that holds right answers (answerKey.ts): any field of the units. */
const AnswerColumnSchema = z
  .string()
  .regex(UNIT_FIELD_NAME, "Choose the column with the right answers")
  .max(64)
  .describe("The unit column with the right answer (answerKey.ts).");

/** A question a check unit checks, and the unit column with its right answer (optional per unit). */
export const CheckQuestionSchema = z.strictObject({
  question: SafeNameSchema,
  answer: AnswerColumnSchema,
});
export type CheckQuestion = z.infer<typeof CheckQuestionSchema>;

/**
 * A question a practice unit checks: the unit column with its right answer
 * (optional per unit), and the message when the answer is wrong, a template
 * that may use $var and $unit (`$unit.explanation`). When it is empty for a
 * unit, the loop's message is shown.
 */
export const PracticeQuestionSchema = CheckQuestionSchema.extend({
  message: z.string().max(2000).optional(),
});
export type PracticeQuestion = z.infer<typeof PracticeQuestionSchema>;

/**
 * The right answers of practice units (docs/architecture.md §6.2): for the
 * `questions` listed, checked in the browser as each question is answered.
 * A wrong answer shows the question's message (else the loop's `message`,
 * else the expected answer), and the coder answers again until right
 * (`retry`, the default) or may go on. How many tries it took is stored
 * with the answer's timing.
 */
export const PracticeAnswersSchema = z.strictObject({
  questions: z.array(PracticeQuestionSchema).max(20).optional(),
  /** Shown when an answer is wrong and its question's message is empty: a template that may use $var and $unit. Default: the expected answer. */
  message: z.string().max(2000).optional(),
  /** Coders answer a wrong question again until right (default); false: they see the feedback and may go on. */
  retry: z.boolean().optional(),
});
export type PracticeAnswers = z.infer<typeof PracticeAnswersSchema>;

/**
 * The right answers of check units (docs/architecture.md §6.2), checked
 * silently on the server: for each of `questions`, its column has the
 * right answer.
 * With `health`: a score that starts at `start`, changes by `wrong` for a
 * wrong answer and by `right` for a right one (never above `start`); at 0 or
 * below the session ends, as at an end item with outcome screen-out: its
 * `message`, and where it sends coders (`redirectUrl` or `redirectSetting`).
 */
export const CheckAnswersSchema = z.strictObject({
  questions: z.array(CheckQuestionSchema).min(1, "Choose the questions check units check").max(20),
  health: z
    .strictObject({
      start: z.number().positive().max(1000),
      wrong: z.number().negative().min(-1000),
      right: z.number().min(0).max(1000).optional(),
      message: z
        .string()
        .optional()
        .describe("Shown when health runs out: a markdown template like an end item's message."),
      redirectUrl: z
        .string()
        .optional()
        .describe("Where to send the coder then, e.g. a panel's return link. May contain $var references."),
      redirectSetting: SafeNameSchema.optional().describe(
        "Instead of redirectUrl: the name of a deployment setting holding the URL (the study's settings).",
      ),
    })
    .optional(),
});
export type CheckAnswers = z.infer<typeof CheckAnswersSchema>;

/** Answer types a check or practice question can have: compared by value (a confirmation has none). */
export const CHECKABLE_TYPES = ["nominal", "ordinal", "swipe", "numeric"] as const;

/**
 * Which of a coder's units a loop includes (docs/architecture.md §6.2): one
 * part of the study (`part`: the units with this value in `part_set`;
 * absent: every unit), the coding units or not (`coding`, default
 * yes), where the test units go (`DEFAULT_PLACEMENT`), with the right
 * answers of practice and check units. Absent: all of them.
 */
export const LoopUnitsSchema = z.strictObject({
  part: SetNameSchema.optional(),
  coding: z.boolean().optional(),
  overlap: PlacementSchema.optional(),
  practice: PlacementSchema.optional(),
  check: PlacementSchema.optional(),
  practiceAnswers: PracticeAnswersSchema.optional(),
  checkAnswers: CheckAnswersSchema.optional(),
});
export type LoopUnits = z.infer<typeof LoopUnitsSchema>;

/** A loop's units settings (`{}` when absent: all the coder's units, test units where `DEFAULT_PLACEMENT` puts them). */
export const loopUnits = (loop: { units?: LoopUnits }): LoopUnits => loop.units ?? {};

/**
 * How the server hands out a loop's units: the loop's filters, and the
 * test units' placements as the distribution works with them (`first`,
 * `last`, `spread`, or `rate`: about one in `every`, where the units are
 * divided without a maximum per coder).
 */
export interface ResolvedLoopUnits {
  /** Only the units of this part (`part_set`). */
  part?: string;
  /** The coding units are included (else only test units). */
  own: boolean;
  overlap?: ResolvedPlacement;
  practice?: ResolvedPlacement & PracticeAnswers;
  check?: ResolvedPlacement & { questions?: CheckQuestion[]; health?: CheckAnswers["health"] };
}
export interface ResolvedPlacement {
  placement: "first" | "last" | "spread" | "rate" | "disabled";
  every?: number;
  rest?: "end" | "drop";
}

/**
 * A loop's units as the server hands them out (`ResolvedLoopUnits`).
 * `openEnded`: the units are divided without a maximum per coder, so how
 * many a coder gets isn't known: test units placed "spread" come at a rate.
 */
export function effectiveLoopUnits(loop: { units?: LoopUnits }, openEnded: boolean): ResolvedLoopUnits {
  const u = loopUnits(loop);
  const place = (p: Placement): ResolvedPlacement => {
    switch (p) {
      case "ignore":
        return { placement: "disabled" };
      case "before":
        return { placement: "first" };
      case "after":
        return { placement: "last" };
      default:
        return openEnded ? { placement: "rate", every: DEFAULT_RATE, rest: "end" } : { placement: "spread" };
    }
  };
  const practice = place(u.practice ?? DEFAULT_PLACEMENT.practice);
  const check = place(u.check ?? DEFAULT_PLACEMENT.check);
  return {
    ...(u.part ? { part: u.part } : {}),
    own: u.coding ?? true,
    overlap: place(u.overlap ?? DEFAULT_PLACEMENT.overlap),
    ...(practice.placement === "disabled" ? {} : { practice: { ...practice, ...u.practiceAnswers } }),
    ...(check.placement === "disabled" ? {} : { check: { ...check, ...u.checkAnswers } }),
  };
}

/** Loop-level distribution settings, shared by `unit_loop` items. */
export const UnitLoopDistributionShape = {
  /** Which of the coder's units the loop includes, and where test units go. Absent: all of them. */
  units: LoopUnitsSchema.optional(),
  /** `random`: each coder gets the units (and the overlap units) in their own random order. Default `sequential`: the units' order. */
  order: z.enum(["sequential", "random"]).optional(),
};
