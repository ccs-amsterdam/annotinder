import type { CoderBlockItem, DesignItem, UnitLoopItem } from "@annotinder/contracts";
import { flattenTree } from "../../../codebook/tree";
import { kindsText, shownKinds, unitKindCounts, type StudyUnits } from "../../../design/unitKinds";

// A block in one line, next to its name in the tree (folded, all it shows):
// "3 survey questions · Random groups (2)", "Normal and overlap units ·
// part pre · 4 questions · 120 units".

const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const questionCount = (items: DesignItem[]) => flattenTree(items).filter((i) => i.type === "question").length;

function coderBlockSummary(block: CoderBlockItem): string {
  const items = flattenTree(block.children);
  const questions = questionCount(block.children);
  const groups = items.flatMap((i) =>
    i.type === "experiment" ? [`Random groups (${i.variable.options.length})`] : [],
  );
  const parts = [...(questions > 0 ? [counted(questions, "survey question")] : []), ...groups];
  return parts.length > 0 ? parts.join(" · ") : "Empty";
}

/** A unit block's units in words: the kinds it shows and how many (units not known yet: nothing). */
function unitsText(loop: UnitLoopItem, units: StudyUnits | undefined): { kinds?: string; total?: string } {
  if (!units) return {};
  if (units.count === 0) return { kinds: "No units yet" };
  const settings = loop.units ?? {};
  const counts = unitKindCounts(units, settings.part);
  const kinds = shownKinds(settings, counts);
  const total = kinds.reduce((sum, kind) => sum + counts[kind], 0);
  return { kinds: kindsText(kinds), total: total > 0 ? counted(total, "unit") : undefined };
}

function unitBlockSummary(loop: UnitLoopItem, units: StudyUnits | undefined): string {
  const { kinds, total } = unitsText(loop, units);
  const part = loop.units?.part;
  return [
    kinds,
    part !== undefined && `part ${part}`,
    counted(questionCount(loop.children as DesignItem[]), "question"),
    total,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A block's summary line. */
export function blockSummary(block: CoderBlockItem | UnitLoopItem, units?: StudyUnits): string {
  return block.type === "coder_block" ? coderBlockSummary(block) : unitBlockSummary(block, units);
}
