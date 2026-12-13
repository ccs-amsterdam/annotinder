import { z } from "zod";
import { SafeNameSchema } from "../common.js";
import type { AnyVariableType } from "./variableTypes.js";
import { SetNameSchema } from "../sets.js";

// Which of a coder's units a unit_loop shows (docs/architecture.md §6.2).
// Which units a coder has is the study's distribution (contracts
// distribution.ts: all units, their own units, or divided), narrowed by an
// experiment that selects units (`condition_set`). A loop only filters that
// list: one part of the study (`part`, a value of `part_set`), the coding
// units yes or no, and where the test units (`test_set`: overlap, practice,
// gold) go (left out, before, after or spread throughout), with the checks
// on practice and gold units; and it may shuffle the order. The design
// refers to the columns' values by name; which units have them lives with
// the units, so a design can be shared and reproduced without revealing
// them.

/**
 * Whether coders' answers to a question can be compared for an agreement
 * rule: one categorical answer (nominal without `multiple`, ordinal, or a
 * swipe). For numbers, several answers or scale items "the same answer" is
 * less obvious; not supported until someone needs it.
 */
export function supportsAgreement(variable: AnyVariableType): boolean {
  return (
    (variable.type === "nominal" && !variable.multiple) || variable.type === "ordinal" || variable.type === "swipe"
  );
}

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
 * Where a loop puts test units (`test_set`: overlap, practice, gold) among
 * the coding units: left out (`ignore`), `before` or `after` them, or
 * `spread` evenly throughout them (with divided units without a maximum of
 * units per coder: about one in ten, at random). A test unit with a part
 * (`part_set`) is only in the loops of that part; without one, in every loop.
 */
export const PlacementSchema = z.enum(["ignore", "before", "after", "spread"]);
export type Placement = z.infer<typeof PlacementSchema>;

/** Where test units go when a loop doesn't say: practice before the coding units, the others spread throughout. */
export const DEFAULT_PLACEMENT: Record<"overlap" | "practice" | "gold", Placement> = {
  overlap: "spread",
  practice: "before",
  gold: "spread",
};

/**
 * The checks on practice units (docs/architecture.md §6.2): for the
 * `questions` listed, a unit's right answer is in its column
 * `answer_<question>` (optional per unit), and its own feedback in
 * `feedback_<question>` (optional). Checked in the browser as each
 * question is answered: a wrong answer shows the feedback, and the coder
 * answers again until right (`retry`, the default) or may go on. How many
 * tries it took is stored with the answer's timing.
 */
export const PracticeCheckSchema = z.strictObject({
  questions: z.array(SafeNameSchema).max(20).optional(),
  /** Shown when an answer is wrong (unless the unit has its own message): a template that may use $var and $unit. Default: the expected answer. */
  message: z.string().max(2000).optional(),
  /** Coders answer a wrong question again until right (default); false: they see the feedback and may go on. */
  retry: z.boolean().optional(),
});
export type PracticeCheck = z.infer<typeof PracticeCheckSchema>;

/**
 * The checks on gold units (docs/architecture.md §6.2), silent: for each of
 * `questions`, the unit's column `answer_<question>` has the right answer.
 * With `health`: a score that starts at `start`, changes by `wrong` for a
 * wrong answer and by `right` for a right one (never above `start`); at 0 or
 * below the session ends, as at an end item with outcome screen-out: its
 * `message`, and where it sends coders (`redirectUrl` or `redirectSetting`).
 */
export const GoldCheckSchema = z.strictObject({
  questions: z.array(SafeNameSchema).min(1, "Choose the questions gold units check").max(20),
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
export type GoldCheck = z.infer<typeof GoldCheckSchema>;

/** Answer types a gold or practice question can have: compared by value (a confirmation has none). */
export const CHECKABLE_TYPES = ["nominal", "ordinal", "swipe", "numeric"] as const;

/**
 * Which of a coder's units a loop includes (docs/architecture.md §6.2): one
 * part of the study (`part`: the units with this value in `part_set`;
 * absent: every unit), the coding units or not (`coding`, default
 * yes), where the test units go (`DEFAULT_PLACEMENT`), with the checks on
 * practice and gold units. Absent: all of them.
 */
export const LoopUnitsSchema = z.strictObject({
  part: SetNameSchema.optional(),
  coding: z.boolean().optional(),
  overlap: PlacementSchema.optional(),
  practice: PlacementSchema.optional(),
  gold: PlacementSchema.optional(),
  practiceCheck: PracticeCheckSchema.optional(),
  goldCheck: GoldCheckSchema.optional(),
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
  practice?: ResolvedPlacement & PracticeCheck;
  gold?: ResolvedPlacement & { questions?: string[]; health?: GoldCheck["health"] };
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
  const gold = place(u.gold ?? DEFAULT_PLACEMENT.gold);
  return {
    ...(u.part ? { part: u.part } : {}),
    own: u.coding ?? true,
    overlap: place(u.overlap ?? DEFAULT_PLACEMENT.overlap),
    ...(practice.placement === "disabled" ? {} : { practice: { ...practice, ...u.practiceCheck } }),
    ...(gold.placement === "disabled" ? {} : { gold: { ...gold, ...u.goldCheck } }),
  };
}

/** Loop-level distribution settings, shared by `unit_loop` items. */
export const UnitLoopDistributionShape = {
  /** Which of the coder's units the loop includes, and where test units go. Absent: all of them. */
  units: LoopUnitsSchema.optional(),
  /** `random`: each coder gets the units (and the overlap units) in their own random order. Default `sequential`: the units' order. */
  order: z.enum(["sequential", "random"]).optional(),
};
