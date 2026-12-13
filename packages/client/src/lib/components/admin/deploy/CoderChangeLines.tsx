import type { CoderChange, CoderChanges } from "@annotinder/contracts";

const coders = (n: number) => `${n} coder${n === 1 ? "" : "s"}`;

/** What a deploy does to the coders who joined without signing in, by the answer given in Settings; null: about nobody. */
function coderChangeLine(change: CoderChange | null): string | null {
  if (!change || change.affected.canContinue === 0) return null;
  const n = change.affected.canContinue;
  if (change.choice === null) return `${coders(n)} ${n === 1 ? "is" : "are"} affected: no answer yet (Settings)`;
  if (change.choice === "block") return `${coders(n)} who joined without signing in ${n === 1 ? "is" : "are"} blocked`;
  return `${coders(n)} who joined without signing in can continue`;
}

/**
 * What the deploy does to coders who are in (the deploy check's
 * `coderChanges`), as answered when how coders join was saved in Settings:
 * said here, not asked again. Nothing without such a change.
 */
export function CoderChangeLines({ changes }: { changes: CoderChanges }) {
  const line = coderChangeLine(changes.join);
  if (line === null) return null;
  return (
    <div role="status" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2.5">
      <p className="font-semibold">Coders who are in</p>
      <ul className="list-disc pl-5">
        <li>{line}.</li>
      </ul>
      <p className="text-xs text-muted-foreground">As you chose in Settings; change it there.</p>
    </div>
  );
}
