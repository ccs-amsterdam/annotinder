import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { DesignEditor } from "../DesignEditor";
import { DeployPage } from "../DeployPage";
import { CodersPage } from "../coders/CodersPage";
import { CodersKind } from "../settings/SettingsSummary";
import { ContactSection } from "../settings/ContactSection";
import { WithStudy } from "../settings/StudyForms";
import { designLabels } from "../results/designLabels";
import { DownloadView } from "../results/DownloadView";
import { QuestionsView } from "../results/QuestionsView";
import { StudyOverview } from "../overview/StudyOverview";
import { UnitsPage } from "../units/UnitsPage";
import { ContinuePicture, FinishedPicture } from "./CoderPictures";
import type { GuidePage, GuideSample as Sample } from "./parseGuide";
import { sampleClient } from "./sampleClient";
import { SAMPLE_ANSWERS } from "./sampleData";
import { SAMPLE, sampleDesign, type SampleStateName } from "./sampleStudy";
import { SampleCoding } from "./SampleCoding";

/** Per state, its API and its own query cache: never mixed with the researcher's study, or with another state. */
const samples = new Map<SampleStateName, { client: ResearcherApi; queries: QueryClient }>();
function sampleOf(state: SampleStateName) {
  let sample = samples.get(state);
  if (!sample) {
    const queries = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    sample = { client: sampleClient(SAMPLE[state]), queries };
    samples.set(state, sample);
  }
  return sample;
}

/** The width each page is drawn at, as on a laptop: the editor wider, with its three panels side by side. */
const DRAWN_WIDTH: Record<GuidePage, number> = {
  Overview: 900,
  Continue: 500,
  Finished: 700,
  Units: 1100,
  Design: 1200,
  Coders: 1000,
  Deploy: 900,
  Results: 800,
  Download: 800,
  Settings: 800,
  Coding: 800,
};
/** The editor's height when drawn (its panels fill the window). */
const EDITOR_HEIGHT = 720;

const noop = () => {};

/** The page, as the researcher's study shows it, from the sample's API. */
function SamplePage({ sample, client }: { sample: Sample; client: ResearcherApi }): ReactNode {
  const state = SAMPLE[sample.state];
  switch (sample.page) {
    case "Units":
      return <UnitsPage client={client} onOpenCoders={noop} />;
    case "Design":
      return (
        <div style={{ height: EDITOR_HEIGHT }}>
          <DesignEditor
            client={client}
            who={state.study}
            version={sampleDesign(state)}
            mode="history"
            wideLayout
            initialSelect={sample.select}
            onSaved={noop}
          />
        </div>
      );
    case "Coders":
      return <CodersPage client={client} onOpenUnits={noop} onOpenSettings={noop} onOpenDeploy={noop} />;
    case "Deploy":
      return <DeployPage client={client} onOpen={noop} />;
    case "Results":
      return <QuestionsView questions={SAMPLE_ANSWERS} labels={designLabels(sampleDesign(state)!)} />;
    case "Download":
      return <DownloadView client={client} />;
    case "Settings":
      return (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <WithStudy client={client}>
            {(study) => (
              <>
                <p className="text-sm">
                  <CodersKind study={study} />
                </p>
                <ContactSection client={client} study={study} />
              </>
            )}
          </WithStudy>
        </div>
      );
    case "Overview":
      return <StudyOverview client={client} onNavigate={noop} onOpenDesign={noop} />;
    case "Continue":
      return <ContinuePicture />;
    case "Finished":
      return <FinishedPicture />;
    case "Coding":
      return null;
  }
}

type Box = { x: number; y: number; width: number; height: number };
const sameBox = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.width - b.width) < 0.5 &&
  Math.abs(a.height - b.height) < 0.5;

/** Where an element is inside the drawn page, unscaled; null while it isn't there (yet). */
function useMarked(page: RefObject<HTMLElement | null>, mark: string | undefined) {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || !mark) return;
    // The page's data arrives after it is drawn: measure again as it changes
    const measure = () => {
      const el = root.querySelector<HTMLElement>(`[data-guide="${mark}"]`);
      if (!el) return setBox(null);
      const outer = root.getBoundingClientRect();
      const inner = el.getBoundingClientRect();
      const scale = outer.width / root.offsetWidth || 1;
      const next = {
        x: (inner.left - outer.left) / scale,
        y: (inner.top - outer.top) / scale,
        width: inner.width / scale,
        height: inner.height / scale,
      };
      // Only a real change: a new box draws again, which may change the page again
      setBox((box) => (box && sameBox(box, next) ? box : next));
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(root, { subtree: true, childList: true, attributes: true });
    return () => observer.disconnect();
  }, [page, mark]);
  // Drawn anew per step (keyed): a box is always this mark's
  return mark ? box : null;
}

/** The width of the space a picture has, kept up to date. */
function useWidth(box: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [box]);
  return width;
}

/** The drawn page's height, kept up to date. */
function useHeight(page: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [page]);
  return height;
}

/**
 * A step's picture: a real page of the sample study in the step's state,
 * drawn at a laptop's width and scaled to fit the space's width (never
 * larger), with the part the step is about outlined and scrolled into view.
 * Inert: it can't be clicked or focused, so nothing changes. The coding
 * screen is the exception: it can be tried (`SampleCoding`).
 */
export function GuideSample({ sample }: { sample: Sample }) {
  if (sample.page === "Coding") return <SampleCoding state={sample.state} />;
  return <SamplePicture sample={sample} />;
}

function SamplePicture({ sample }: { sample: Sample }) {
  const space = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const width = useWidth(space);
  const height = useHeight(page);
  const marked = useMarked(page, sample.mark);
  const drawn = DRAWN_WIDTH[sample.page];
  const scale = width ? Math.min(1, width / drawn) : 0;
  const { client, queries } = sampleOf(sample.state);
  useScrollIntoView(space, marked, scale);

  return (
    <div ref={space} className="h-full w-full overflow-y-auto">
      <div
        className="relative mx-auto overflow-hidden rounded-lg border border-border bg-page"
        style={{ width: drawn * scale, height: height * scale }}
        aria-label="The sample study"
        role="img"
      >
        <div
          ref={page}
          inert
          className="absolute top-0 left-0 p-4"
          style={{ width: drawn, transform: `scale(${scale})`, transformOrigin: "top left" }}
        >
          <QueryClientProvider client={queries}>
            <SamplePage sample={sample} client={client} />
          </QueryClientProvider>
        </div>
        {marked && (
          <div
            data-testid="guide-mark"
            className="pointer-events-none absolute rounded-lg border-2 border-ember"
            style={{
              left: (marked.x - 4) * scale,
              top: (marked.y - 4) * scale,
              width: (marked.width + 8) * scale,
              height: (marked.height + 8) * scale,
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Scrolls the space so the marked part shows, once it is found. */
function useScrollIntoView(
  space: RefObject<HTMLElement | null>,
  marked: { y: number; height: number } | null,
  scale: number,
) {
  const top = marked ? marked.y * scale : null;
  useLayoutEffect(() => {
    const el = space.current;
    if (!el || top === null) return;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 40) el.scrollTo({ top: Math.max(0, top - 40) });
  }, [space, top]);
}
