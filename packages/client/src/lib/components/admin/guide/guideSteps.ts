import type { TabId } from "../../../admin/tabs";
import { parseGuideSection, studyPageOf, type GuideSection } from "./parseGuide";

// The guide (docs/client.md §7, "Guide"): short tutorials that build a
// sample study step by step, like a slideshow. A step says one thing in a few
// lines and shows it: a real page of the sample study in that step's state,
// read only, with the part it is about outlined. The sections are the
// Markdown files in ./content (`parseGuide.ts` has their format).

const files = import.meta.glob("./content/*.md", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;

export const GUIDE_SECTIONS: GuideSection[] = Object.entries(files)
  .map(([path, raw]) => parseGuideSection(raw, path.replace(/^.*\//, "")))
  .sort((a, b) => a.order - b.order);

/** Every step in order, with its section: Next and Back go through these. */
export const GUIDE_FLOW = GUIDE_SECTIONS.flatMap((section, s) => section.steps.map((step, i) => ({ s, i, step })));

/** The first step about a page (none: the guide's first step). */
export function firstStepOn(page: TabId): { section: number; step: number } {
  const found = GUIDE_FLOW.find((f) => f.step.sample && studyPageOf(f.step.sample.page) === page);
  return found ? { section: found.s, step: found.i } : { section: 0, step: 0 };
}
