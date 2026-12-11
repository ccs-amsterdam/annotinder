import type { CoderChange, CoderChanges, ExistingCoders } from "@annotinder/contracts";

const coders = (n: number) => `${n} coder${n === 1 ? "" : "s"}`;

/** What a deploy does to the coders a change is about, by the answer given on the Coders page. */
const DOES: Record<"join" | "distribution", Record<ExistingCoders, (n: number) => string>> = {
  join: {
    keep: (n) => `${coders(n)} who joined without signing in can continue`,
    move: (n) => `${coders(n)} who joined without signing in can continue`,
    block: (n) => `${coders(n)} who joined without signing in ${n === 1 ? "is" : "are"} blocked`,
  },
  distribution: {
    keep: (n) => `${coders(n)} keep${n === 1 ? "s" : ""} the way they get units`,
    move: (n) => `${coders(n)} get${n === 1 ? "s" : ""} units the new way`,
    block: (n) => `${coders(n)} who get${n === 1 ? "s" : ""} units another way ${n === 1 ? "is" : "are"} blocked`,
  },
};

/** One change in a line; null when it is about nobody who can still continue. */
function coderChangeLine(setting: "join" | "distribution", change: CoderChange | null): string | null {
  if (!change || change.affected.canContinue === 0) return null;
  const n = change.affected.canContinue;
  if (change.choice === null) return `${coders(n)} ${n === 1 ? "is" : "are"} affected: no answer yet (Coders page)`;
  return DOES[setting][change.choice](n);
}

/**
 * What the deploy does to coders who are in (the deploy check's
 * `coderChanges`), as answered when the settings were saved on the Coders
 * page: said here, not asked again. Nothing without such a change.
 */
export function CoderChangeLines({ changes }: { changes: CoderChanges }) {
  const lines = [coderChangeLine("join", changes.join), coderChangeLine("distribution", changes.distribution)].filter(
    (line) => line !== null,
  );
  if (lines.length === 0) return null;
  return (
    <div role="status" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2.5">
      <p className="font-semibold">Coders who are in</p>
      <ul className="list-disc pl-5">
        {lines.map((line) => (
          <li key={line}>{line}.</li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">As you chose on the Coders page; change it there.</p>
    </div>
  );
}
