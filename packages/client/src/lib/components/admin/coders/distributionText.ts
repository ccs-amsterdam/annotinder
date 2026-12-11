import type { CoderKind, Distribution, DistributionMode } from "@annotinder/contracts";

/** The modes, in order, with what each means; `expertOnly`: not for a crowd. */
export const MODES: { mode: DistributionMode; label: string; text: string; expertOnly?: boolean }[] = [
  { mode: "all", label: "All units", text: "Every coder gets every unit of each unit loop." },
  {
    mode: "divided",
    label: "Divided from a shared queue",
    text: "Coders draw units from one queue while they code, until each unit has enough coders.",
  },
  {
    mode: "own",
    label: "A set per coder",
    text: "Each coder gets the units of their set. A coder without one can't start.",
    expertOnly: true,
  },
];

/** The modes a kind of coders can have. */
export const modesFor = (kind: CoderKind) => MODES.filter((m) => !m.expertOnly || kind === "expert");

const label = (mode: DistributionMode) => MODES.find((m) => m.mode === mode)!.label;

/** Coders per unit in words: "1 coder", "2–6 coders". */
function coders(min: number, max: number | undefined): string {
  const n = max === undefined || max === min ? `${min}` : `${min}–${max}`;
  return `${n} coder${n === "1" ? "" : "s"}`;
}

/** The distribution in one line: "Divided from a shared queue: each unit to 2–6 coders, random". */
export function distributionSummary(distribution: Distribution): string {
  if (distribution.mode !== "divided") return label(distribution.mode);
  const { codersPerUnit, until, priority, batchSize } = distribution.divide;
  const each = until
    ? `each unit until ${until.agree} coders agree${codersPerUnit?.max ? ` (at most ${codersPerUnit.max})` : ""}`
    : `each unit to ${coders(codersPerUnit?.min ?? 1, codersPerUnit?.max)}`;
  const order = priority === "batch" ? `random, in batches of ${batchSize}` : "random";
  return `${label("divided")}: ${each}, ${order}`;
}
