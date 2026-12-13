import type { Distribution, DistributionMode } from "@annotinder/contracts";

/** The ways of getting units, in order, with what each means. */
export const MODES: { mode: DistributionMode; label: string; text: string }[] = [
  { mode: "all", label: "All units", text: "Every coder gets every unit in all unit questions." },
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

/** Coders per unit in words: "1 coder", "2–6 coders". */
function coders(min: number, max: number | undefined): string {
  const n = max === undefined || max === min ? `${min}` : `${min}–${max}`;
  return `${n} coder${n === "1" ? "" : "s"}`;
}

/** How coders get units in a few words: "All units", "Mixed". */
export const distributionLabel = (distribution: Distribution): string =>
  distribution.mode === "mixed" ? MIXED.label : label(distribution.mode);

/** The distribution in one line: "Units that still need coders: each unit to 2–6 coders, random". */
export function distributionSummary(distribution: Distribution): string {
  if (distribution.mode !== "divided") return distributionLabel(distribution);
  const { codersPerUnit, until, priority, batchSize } = distribution.divide;
  const each = until
    ? `each unit until ${until.agree} coders agree${codersPerUnit?.max ? ` (at most ${codersPerUnit.max})` : ""}`
    : `each unit to ${coders(codersPerUnit?.min ?? 1, codersPerUnit?.max)}`;
  const order = priority === "batch" ? `random, in batches of ${batchSize}` : "random";
  return `${label("divided")}: ${each}, ${order}`;
}
