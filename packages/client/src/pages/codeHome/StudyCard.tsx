import { ArrowRight, CircleCheck, LogOut } from "lucide-react";
import { continueUrl, type StudyEntry } from "../../lib/session/studies";

const ENDED: Record<string, string> = { complete: "Finished", screenout: "Ended", quit: "Stopped" };

function when(date: Date): string {
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

/** A list of studies under its title; without studies, nothing, or the `empty` line. */
export function StudySection({ title, entries, empty }: { title: string; entries: StudyEntry[]; empty?: string }) {
  if (entries.length === 0 && !empty) return null;
  return (
    <section className="mt-6" aria-label={title}>
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {entries.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{empty}</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {entries.map((entry) => (
          <li key={continueUrl(entry)}>
            <StudyCard entry={entry} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A study to open: its title, how far the coder got, and Start or Continue. */
export function StudyCard({ entry }: { entry: StudyEntry }) {
  const { study } = entry;
  const ended = study.ended ? ENDED[study.ended] : null;
  return (
    <a
      href={continueUrl(entry)}
      // A finished study: a faint leaf tint
      className={`group flex items-center gap-3 rounded-xl border px-4 py-3 shadow-sm transition-colors hover:border-wood/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
        study.ended === "complete" ? "border-leaf/40 bg-leaf/10" : "border-border bg-card"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{study.title ?? "Untitled study"}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {study.lastActive === null ? (
            "Not started yet"
          ) : (
            <>
              {study.units > 0 ? `${study.units} unit${study.units === 1 ? "" : "s"} done · ` : ""}
              last active {when(study.lastActive)}
              {entry.elsewhere ? " · on another device" : ""}
            </>
          )}
        </p>
      </div>
      {ended ? (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
            study.ended === "complete" ? "bg-leaf/20 font-medium text-leaf-strong" : "bg-muted text-muted-foreground"
          }`}
        >
          {study.ended === "quit" ? <LogOut className="h-3.5 w-3.5" /> : <CircleCheck className="h-3.5 w-3.5" />}
          {ended}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
          {study.lastActive === null ? "Start" : "Continue"}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      )}
    </a>
  );
}
