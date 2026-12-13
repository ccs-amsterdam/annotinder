import type { TabId } from "../../../admin/tabs";
import { parseFrontMatter } from "../../../help/topicText";
import { SAMPLE_STATES, type SampleStateName } from "./sampleStudy";

// Reading the guide's content (docs/client.md §7, "Guide"): a Markdown file
// per section in ./content, each a short tutorial. Its front matter names the
// section (title, order); each `## Title {#id}` heading starts a step. The
// first line under a heading may be an HTML comment saying what the step shows: a
// page of the sample study in one of its states (`sampleStudy.ts`), with an
// element marked by its `data-guide` name and, on the Design page, an item
// selected. The rest is the step's text.
//
//   ## The topic question {#topic}
//   <!-- page: Design, state: topic, select: topic, mark: item-form -->
//   Select the loop ...

/**
 * The pages a step can show: the study's pages (the Results page's answers
 * per question, or its download), and what coders see: the coding screen,
 * the continue link and the end of the study.
 */
const GUIDE_PAGES = [
  "Overview",
  "Units",
  "Design",
  "Coders",
  "Deploy",
  "Links",
  "Results",
  "Download",
  "Settings",
  "Coding",
  "Continue",
  "Finished",
] as const;
/** The pages coders see: not a page of the study. */
const CODER_PAGES: readonly GuidePage[] = ["Coding", "Continue", "Finished"];
export type GuidePage = (typeof GUIDE_PAGES)[number];

/** What a step shows. */
export interface GuideSample {
  page: GuidePage;
  state: SampleStateName;
  /** The `data-guide` name of the element outlined. */
  mark?: string;
  /** On the Design page: the item selected, by name. */
  select?: string;
}

export interface GuideStep {
  id: string;
  title: string;
  /** Markdown: a few short lines or bullets. */
  body: string;
  sample?: GuideSample;
}

export interface GuideSection {
  title: string;
  /** Its place among the sections. */
  order: number;
  steps: GuideStep[];
}

const HEADING = /^## +(.*)$/;
const TITLE_AND_ID = /^(.+?) +\{#([a-z0-9-]+)\}$/;

const isOneOf = <T extends string>(list: readonly T[], value: string | undefined): value is T =>
  list.includes(value as T);

/** `page: Design, state: topic` as its keys and values. */
function parsePairs(text: string, where: string): Record<string, string> {
  const pairs: Record<string, string> = {};
  for (const part of text.split(",")) {
    const at = part.indexOf(":");
    if (at < 0) throw new Error(`${where}: "${part.trim()}" should be "key: value"`);
    pairs[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return pairs;
}

function parseSample(text: string, where: string): GuideSample {
  const { page, state, mark, select, ...unknown } = parsePairs(text, where);
  const extra = Object.keys(unknown)[0];
  if (extra) throw new Error(`${where}: unknown "${extra}"`);
  if (!isOneOf(GUIDE_PAGES, page)) throw new Error(`${where}: page is one of ${GUIDE_PAGES.join(", ")}`);
  if (!isOneOf(SAMPLE_STATES, state)) throw new Error(`${where}: state is one of ${SAMPLE_STATES.join(", ")}`);
  if (select && page !== "Design") throw new Error(`${where}: select goes with "page: Design"`);
  return { page, state, ...(mark ? { mark } : {}), ...(select ? { select } : {}) };
}

/** The study page a step's page is on (the coding screen: none). */
export const studyPageOf = (page: GuidePage): TabId | null =>
  CODER_PAGES.includes(page) ? null : page === "Download" ? "Results" : (page as TabId);

/** A line that is a whole HTML comment (`<!-- ... -->`): its text, trimmed; else null. */
function commentText(line: string | undefined): string | null {
  const text = line?.trim() ?? "";
  if (!text.startsWith("<!--") || !text.endsWith("-->") || text.length < 7) return null;
  return text.slice(4, -3).trim();
}

function parseStep(heading: string, lines: string[], file: string): GuideStep {
  const match = TITLE_AND_ID.exec(heading.trim());
  if (!match) throw new Error(`${file}: "## ${heading}" needs an id, as in "## Title {#id}"`);
  const [, title, id] = match;
  // The first line with text may be the comment
  const first = lines.findIndex((l) => l.trim() !== "");
  const comment = first < 0 ? null : commentText(lines[first]);
  const sample = comment !== null ? parseSample(comment, `${file} #${id}`) : undefined;
  const body = lines
    .slice(comment !== null ? first + 1 : 0)
    .join("\n")
    .trim();
  if (!body) throw new Error(`${file} #${id}: the step has no text`);
  return { id, title, body, ...(sample ? { sample } : {}) };
}

/** The steps of a section's text: each heading with the lines under it. Text before the first heading (a note on the format) isn't a step. */
function parseSteps(body: string, file: string): GuideStep[] {
  const steps: GuideStep[] = [];
  let open: { heading: string; lines: string[] } | null = null;
  const close = () => open && steps.push(parseStep(open.heading, open.lines, file));
  for (const line of body.split(/\r?\n/)) {
    const heading = HEADING.exec(line);
    if (heading) {
      close();
      open = { heading: heading[1], lines: [] };
    } else open?.lines.push(line);
  }
  close();
  return steps;
}

/** A section file as its section and steps; an error says what is wrong and where. */
export function parseGuideSection(raw: string, file: string): GuideSection {
  const { meta, body } = parseFrontMatter(raw);
  const order = Number(meta.order);
  if (!meta.title || !Number.isFinite(order)) throw new Error(`${file}: the front matter needs a title and an order`);
  const steps = parseSteps(body, file);
  if (steps.length === 0) throw new Error(`${file}: no steps ("## Title {#id}")`);
  return { title: meta.title, order, steps };
}
