import type { ReactNode } from "react";

// The questions of the Coders page's setup (a team's way, a crowd's three
// questions): a title with its answers as radio buttons below it.

/** A question with its answers (`Answer`) as a radio group. */
export function Question({ title, help, children }: { title: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={title} className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 font-medium">
        {title}
        {help}
      </span>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">{children}</div>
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
