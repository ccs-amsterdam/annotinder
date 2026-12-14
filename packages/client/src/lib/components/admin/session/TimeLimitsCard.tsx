import { useState } from "react";
import { MAX_FINISH_MINUTES, type TimeToFinish } from "@annotinder/contracts";
import { DurationInput } from "./DurationInput";
import { ReopenSetting } from "./ReopenSetting";

/** The time to finish offered when it is turned on: three days. */
const DEFAULT_FINISH_MINUTES = 3 * 24 * 60;

/** A date as a `datetime-local` input shows it: local time, to the minute. */
function localInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** The date offered when it is turned on: a week from now, on the hour. */
function defaultFinishBy(): Date {
  const date = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  date.setMinutes(0, 0, 0);
  return date;
}

/**
 * The study's time limits (Settings, docs/client.md §7): the time to finish
 * (contracts `TimeToFinish`) and how long coders can go back after
 * finishing (`ReopenSetting`).
 */
export function TimeLimitsCard({
  finish,
  onFinishChange,
  reopenMinutes,
  onReopenChange,
}: {
  finish: TimeToFinish;
  onFinishChange: (finish: TimeToFinish) => void;
  reopenMinutes: number | null;
  onReopenChange: (value: number | null) => void;
}) {
  return (
    <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-4 shadow-sm">
      <h3 className="text-sm font-semibold">Time limits</h3>
      <TimeToFinishSetting value={finish} onChange={onFinishChange} />
      <ReopenSetting value={reopenMinutes} onChange={onReopenChange} />
    </section>
  );
}

/** The time to finish: a time after starting, a date, both or neither (no limit). */
function TimeToFinishSetting({ value, onChange }: { value: TimeToFinish; onChange: (value: TimeToFinish) => void }) {
  // What turning a limit on uses: the last value it had
  const [minutes, setMinutes] = useState(value.finishMinutes ?? DEFAULT_FINISH_MINUTES);
  const [date, setDate] = useState(() => value.finishBy ?? defaultFinishBy());
  const afterStart = value.finishMinutes !== null;
  const byDate = value.finishBy !== null;

  return (
    <fieldset className="flex flex-col gap-2 text-sm text-foreground">
      <legend className="mb-1 text-sm font-medium">Time to finish</legend>
      <p className="text-xs text-muted-foreground">
        After it, coders who haven&apos;t finished can&apos;t go on; their answers are kept.
      </p>
      <label className="flex cursor-pointer flex-wrap items-center gap-1.5">
        <input
          type="checkbox"
          checked={afterStart}
          onChange={(e) => onChange({ ...value, finishMinutes: e.target.checked ? minutes : null })}
          className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
        />
        Within
        <DurationInput
          label="Time to finish after starting"
          minutes={minutes}
          min={1}
          max={MAX_FINISH_MINUTES}
          disabled={!afterStart}
          onChange={(next) => {
            setMinutes(next);
            onChange({ ...value, finishMinutes: next });
          }}
        />
        of starting
      </label>
      <label className="flex cursor-pointer flex-wrap items-center gap-1.5">
        <input
          type="checkbox"
          checked={byDate}
          onChange={(e) => onChange({ ...value, finishBy: e.target.checked ? date : null })}
          className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
        />
        Before
        <input
          type="datetime-local"
          aria-label="Date to finish before"
          value={localInputValue(date)}
          disabled={!byDate}
          onChange={(e) => {
            const next = new Date(e.target.value);
            if (Number.isNaN(next.getTime())) return;
            setDate(next);
            onChange({ ...value, finishBy: next });
          }}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50"
        />
      </label>
    </fieldset>
  );
}
