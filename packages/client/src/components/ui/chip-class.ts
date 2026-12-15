import { cn } from "cn";

/** A chip in a row of them (the Units page's sets, the Coders page's groups); `active`: the one shown. */
export const chipClass = (active: boolean) =>
  cn(
    "shrink-0 rounded-full border px-2.5 py-1 text-xs whitespace-nowrap transition-colors",
    active ? "border-primary bg-primary/10 font-semibold text-foreground" : "border-border hover:border-primary/50",
  );
