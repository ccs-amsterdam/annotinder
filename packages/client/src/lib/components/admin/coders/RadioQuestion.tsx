import type { ReactNode } from "react";
import type { DistributionResponse } from "@annotinder/contracts";

// The questions at the top of the Coders page (a team's way, a crowd's
// three questions): a title with its answers as radio buttons in a line.

/** A question with its answers (`Answer`) as a radio group. */
export function Question({ title, help, children }: { title: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={title} className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="flex items-center gap-1.5 font-medium">
        {title}
        {help}
      </span>
      {children}
    </div>
  );
}

export function Answer({
  name,
  checked,
  disabled,
  title,
  onChoose,
  children,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  title?: string;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-2" title={title}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onChoose} />
      {children}
    </label>
  );
}

/** Under a way that is saved into the draft: "Saved; deploy to apply it." while the deployed way differs. */
export function DeployToApply({ data, live }: { data: DistributionResponse; live: boolean }) {
  if (!live || data.deployed?.mode === data.draft.mode) return null;
  return <p className="text-xs text-muted-foreground">Saved; deploy to apply it.</p>;
}
