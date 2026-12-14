import type { DeploymentStatus, Distribution, DistributionMode, Divide } from "@annotinder/contracts";

/** The ways of getting units, in order, with what each means. */
export const MODES: { mode: DistributionMode; label: string; text: string }[] = [
  { mode: "all", label: "All units", text: "Every coder gets every unit in all unit blocks." },
  {
    mode: "divided",
    label: "Units that still need coders",
    text: "Coders get units while they code, until each unit has enough coders. Every coding of a unit counts, whoever made it.",
  },
  {
    mode: "own",
    label: "A set per coder",
    text: "Each coder gets the units of their set. A coder without one can't start.",
  },
];

/** Mixed, with what it means. */
export const MIXED = {
  label: "Mixed",
  text: "Coders who are in keep their way. You choose a way for each coder you add, and coders who join by a link get that link's way (a link per way).",
};

const label = (mode: DistributionMode) => MODES.find((m) => m.mode === mode)!.label;

/** How coders get units in a few words: "All units", "Mixed". */
export const distributionLabel = (distribution: Distribution): string =>
  distribution.mode === "mixed" ? MIXED.label : label(distribution.mode);

const unitsHave = (n: number, total?: number) =>
  `${n}${total === undefined ? "" : ` of ${total}`} unit${(total ?? n) === 1 ? " has" : "s have"}`;
const coders = (n: number) => `${n} coder${n === 1 ? "" : "s"}`;

/**
 * A queue's progress in words, by finished codings: "120 of 400 units have at least
 * 2 coders; 30 units have 3, the most." With an agreement rule, the units
 * whose coders agree, and those that reached the most without.
 */
export function queueProgressText(q: DeploymentStatus["sources"][number], divide: Divide): string {
  const max = divide.codersPerUnit?.max;
  if (divide.until)
    return `${unitsHave(q.completeUnits, q.totalUnits)} ${divide.until.agree} coders who agree; ${unitsHave(q.fullUnits - q.completeUnits)} ${max}, the most, without.`;
  const min = divide.codersPerUnit?.min ?? 1;
  const most = max !== undefined && max > min ? `; ${unitsHave(q.fullUnits)} ${max}, the most` : "";
  return `${unitsHave(q.completeUnits, q.totalUnits)} at least ${coders(min)}${most}.`;
}
