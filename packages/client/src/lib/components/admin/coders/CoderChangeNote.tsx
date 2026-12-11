import type { CoderChange } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { storedChoiceText, unansweredText, type ChangedSetting } from "./existingCodersText";

/**
 * Under a setting: what the next deploy does to the coders who are in, as
 * answered when the setting was saved. A change nobody answered yet asks
 * for an answer (`onChoose`).
 */
export function CoderChangeNote({
  change,
  about,
  onChoose,
}: {
  change: CoderChange | null | undefined;
  about: ChangedSetting;
  onChoose: (change: CoderChange) => void;
}) {
  if (!change) return null;
  const stored = storedChoiceText(change, about);
  const open = unansweredText(change);
  if (stored) return <p className="basis-full text-xs text-muted-foreground">{stored}</p>;
  if (!open) return null;
  return (
    <p className="flex basis-full flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
      {open}
      <Button variant="outline" size="sm" className="h-6 text-xs" onClick={() => onChoose(change)}>
        Choose
      </Button>
    </p>
  );
}
