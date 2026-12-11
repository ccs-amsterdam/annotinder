import { X } from "lucide-react";
import type { WelcomeBack } from "../../studyManager/types";

/** "12 of 40 done", or "12 done" when the total isn't known. */
function welcomeBackText({ done, total }: WelcomeBack): string {
  const count = total === null ? `${done} done` : `${done} of ${total} done`;
  return `Welcome back: you continue where you left off (${count})`;
}

/** A coder who joined by a link coming back to their session: where they left off, until dismissed. Information only. */
export function WelcomeBackLine({ welcome, onDismiss }: { welcome: WelcomeBack; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-2 border-b border-border px-4 py-1 text-xs text-muted-foreground"
    >
      <span>{welcomeBackText(welcome)}</span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="rounded p-0.5 hover:bg-muted hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
