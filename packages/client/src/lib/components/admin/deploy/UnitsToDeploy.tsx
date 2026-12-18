import type { ReactNode } from "react";
import type { PendingChanges } from "@annotinder/contracts";
import { HelpButton } from "../../../help/HelpButton";
import { describeUnitChanges } from "../../../admin/unitChanges";

type UnitChanges = PendingChanges["units"];

/**
 * The units part of a later deploy, when they changed: the draft units and
 * sets with a checkbox. `children`: what is asked when they are deployed.
 */
export function UnitsToDeploy({
  changes,
  included,
  onIncludedChange,
  children,
}: {
  /** The draft units against the deployed ones; null: not known yet. */
  changes: UnitChanges | null;
  included: boolean;
  onIncludedChange: (included: boolean) => void;
  children?: ReactNode;
}) {
  const summary = changes && describeUnitChanges(changes);
  return (
    <section className="space-y-1 rounded-md border border-border p-3">
      <label className="flex items-center gap-2 font-semibold text-foreground">
        <input type="checkbox" checked={included} onChange={(e) => onIncludedChange(e.target.checked)} />
        Units and sets
        {summary ? `: ${summary}` : ""}
      </label>
      {!included && <p className="text-xs text-muted-foreground">The units stay drafts, for a later deploy.</p>}
      {included && children}
    </section>
  );
}

/** What returning coders who got new units are told (`{n}`: how many); empty: nothing. */
export function NewUnitsMessage({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="block space-y-1">
      <span className="flex items-center gap-1 font-medium text-foreground">
        Coders who get new units are told
        <HelpButton label="About the new units message">
          Shown once, when a coder comes back and has units they didn&apos;t have before (you added units or moved units
          to them). {"{n}"} is how many. Leave it empty to tell them nothing. A finished session opens again for them,
          unless it has closed.
        </HelpButton>
      </span>
      <input
        aria-label="Message for coders who get new units"
        value={value}
        maxLength={500}
        placeholder="Nothing"
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm"
      />
    </label>
  );
}

/** The Coders setup (the Coders page: who can join, how units are assigned, how a crowd takes part, the most coders), when it changed: with a checkbox. */
export function DistributionToDeploy({
  included,
  onIncludedChange,
}: {
  included: boolean;
  onIncludedChange: (included: boolean) => void;
}) {
  return (
    <section className="space-y-1 rounded-md border border-border p-3">
      <label className="flex items-center gap-2 font-semibold text-foreground">
        <input type="checkbox" checked={included} onChange={(e) => onIncludedChange(e.target.checked)} />
        Coders setup
      </label>
      <p className="text-xs text-muted-foreground">
        {included
          ? "Changed on the Coders page: deploying applies it."
          : "The change stays a draft, for a later deploy."}
      </p>
    </section>
  );
}
