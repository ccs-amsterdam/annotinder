import type { ReactNode } from "react";
import { cn } from "cn";

/** A row of tabs: `tabs` by name, with an optional label each; `tab` is the one shown. */
export function TabList<T extends string>({
  label,
  tabs,
  tab,
  labels,
  onChange,
}: {
  label: string;
  tabs: readonly T[];
  tab: T;
  labels?: Partial<Record<T, ReactNode>>;
  onChange: (tab: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 border-b border-border">
      {tabs.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          aria-selected={tab === t}
          onClick={() => onChange(t)}
          className={cn(
            "-mb-px cursor-pointer border-b-2 px-3 py-1.5 text-sm font-medium transition-colors",
            tab === t
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {labels?.[t] ?? t}
        </button>
      ))}
    </div>
  );
}
