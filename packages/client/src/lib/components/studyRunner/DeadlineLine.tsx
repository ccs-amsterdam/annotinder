import { X } from "lucide-react";

/** A deadline as coders read it, e.g. "Tue 16 Dec, 14:00" (their own locale and time zone). */
function deadlineText(deadline: Date): string {
  return deadline.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A new coder's time to finish: when it ends, until dismissed. Information only. */
export function DeadlineLine({ deadline, onDismiss }: { deadline: Date; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-2 border-b border-border px-4 py-1 text-xs text-muted-foreground"
    >
      <span>Please finish by {deadlineText(deadline)}</span>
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
