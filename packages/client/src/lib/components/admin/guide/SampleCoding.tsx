import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { toCoderItems } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { fakeCoderServer } from "../../../studyManager/fakeCoderServer";
import { CodingScreen } from "../../studyRunner/CodingScreen";
import { SAMPLE, type SampleStateName } from "./sampleStudy";

const noop = () => {};

/** The units Anna gets: her set, then the overlap units. */
const ANNA_UNITS = [1, 2, 3, 4, 11, 12];

/**
 * The sample study as a coder sees it: the real coding screen, run in
 * memory (studyManager/fakeCoderServer.ts), so it can be tried; nothing is
 * stored. "Start again" begins a new session.
 */
export function SampleCoding({ state }: { state: SampleStateName }) {
  const [run, setRun] = useState(0);
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>This is what Anna sees. Nothing is saved.</span>
        <Button variant="ghost" size="sm" onClick={() => setRun((n) => n + 1)}>
          <RotateCcw className="h-3.5 w-3.5" /> Start again
        </Button>
      </div>
      <div className="min-h-[28rem] flex-1 overflow-hidden rounded-lg border border-border bg-page">
        <SampleSession key={run} state={state} />
      </div>
    </div>
  );
}

/** One session of the sample study, on its own in-memory server. */
function SampleSession({ state }: { state: SampleStateName }) {
  const [coderApi] = useState(() => {
    const sample = SAMPLE[state];
    return fakeCoderServer({
      title: "News headlines",
      items: toCoderItems(sample.items ?? []) as never,
      units: {
        loop_1: sample.units
          .filter((u) => ANNA_UNITS.includes(u.id))
          .map((u) => ({ id: u.id, externalId: u.externalId, data: u.data })),
      },
    });
  });
  return (
    <CodingScreen
      coderApi={coderApi}
      baseUrl=""
      preview
      newSession={false}
      onStartNewSession={noop}
      researcherCodes={false}
      onCodeAnyway={noop}
    />
  );
}
