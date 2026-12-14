import { useState, type ReactNode } from "react";
import { DEFAULT_REOPEN_MINUTES, MAX_REOPEN_MINUTES } from "@annotinder/contracts";
import { DurationInput } from "./DurationInput";

/** The setting's words: the question, each choice and what it means. */
export interface ReopenLabels {
  legend: string;
  keep: string;
  keepText: ReactNode;
  close: string;
  closeText: ReactNode;
}

/** The study settings' words. */
const SETTINGS_LABELS: ReopenLabels = {
  legend: "When coders finish",
  keep: "Keep their session open",
  keepText: "They can always go back to their answers, and pick up units you add later.",
  close: "Close it, after",
  closeText:
    "Until then they can go back to fix a mistake or code units you add; after it they see only the end screen.",
};

/**
 * Whether finished sessions stay open (`reopenMinutes` null) or close, and
 * how long coders can go back before they do (contracts `StudyWrite`).
 * Study settings and, in its own words, the first deploy.
 */
export function ReopenSetting({
  value,
  onChange,
  name = "reopen",
  labels = SETTINGS_LABELS,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  /** The radio group's name: unique on the page. */
  name?: string;
  labels?: ReopenLabels;
}) {
  // The time shown while sessions stay open: what closing would use
  const [closeAfter, setCloseAfter] = useState(value ?? DEFAULT_REOPEN_MINUTES);
  const setMinutes = (minutes: number) => {
    setCloseAfter(minutes);
    onChange(minutes);
  };

  return (
    <fieldset className="flex flex-col gap-2 text-sm text-foreground">
      <legend className="mb-1 text-sm font-medium">{labels.legend}</legend>
      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="radio"
          name={name}
          checked={value === null}
          onChange={() => onChange(null)}
          className="mt-1 h-4 w-4 border-input text-primary focus:ring-primary"
        />
        <span>
          {labels.keep}
          <span className="block text-xs text-muted-foreground">{labels.keepText}</span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="radio"
          name={name}
          checked={value !== null}
          onChange={() => onChange(closeAfter)}
          className="mt-1 h-4 w-4 border-input text-primary focus:ring-primary"
        />
        <span className="flex flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            {labels.close}
            <DurationInput
              label="Time to go back"
              minutes={closeAfter}
              max={MAX_REOPEN_MINUTES}
              disabled={value === null}
              onChange={setMinutes}
            />
          </span>
          <span className="text-xs text-muted-foreground">{labels.closeText}</span>
        </span>
      </label>
    </fieldset>
  );
}
