import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CircleCheck, Link2, Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { coderLoginUrl } from "../lib/session/coderSession";
import { continueUrl, loadStudies, type StudyEntry } from "../lib/session/studies";

const ENDED: Record<string, string> = { complete: "Finished", screenout: "Ended", quit: "Stopped" };

function when(date: Date): string {
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

/**
 * The coder section's home (`/code`): a team's studies, for a coder who
 * signed in (on any device; also ones they haven't opened, to start), and
 * the crowd studies this browser takes part in, to continue them; how to
 * start one: from the link a researcher gives you; and logging in, for a
 * team's studies.
 */
export function CodeHomePage({
  apiUrl,
  dev = false,
  canLogIn = false,
}: {
  apiUrl: string;
  dev?: boolean;
  /** The server has a login and nobody is logged in. */
  canLogIn?: boolean;
}) {
  const [studies, setStudies] = useState<StudyEntry[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadStudies(apiUrl).then((s) => live && setStudies(s));
    return () => {
      live = false;
    };
  }, [apiUrl]);

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <h1 className="font-heading text-2xl font-bold tracking-tight">Code</h1>
      {studies === null ? (
        <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Looking for your studies…
        </p>
      ) : (
        <>
          <StudySection title="Your team studies" entries={studies.filter((e) => e.study.kind === "team")} />
          <StudySection title="On this device" entries={studies.filter((e) => e.study.kind === "crowd")} />
        </>
      )}
      <div className="mt-6 rounded-xl border border-dashed border-border bg-card p-6 text-center">
        <Link2 className="mx-auto h-8 w-8 text-muted-foreground" />
        <p className="mt-3 font-medium">Start from a link</p>
        <p className="mt-1 text-sm text-muted-foreground">
          You take part in a study through the link its researcher gave you. Open that link to begin; the studies you
          started in this browser show up here.
        </p>
      </div>
      {canLogIn && <LogInCard />}
      {dev && (
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Development server:{" "}
          <Link
            to="/code/$deployment"
            // The demo study's public id (the server's seed.ts)
            params={{ deployment: "demostudy001" }}
            search={{ link: "demo-secret" }}
            className="underline"
          >
            try the demo study
          </Link>
        </p>
      )}
    </main>
  );
}

/** A list of studies under its title; nothing without studies. */
function StudySection({ title, entries }: { title: string; entries: StudyEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className="mt-6" aria-label={title}>
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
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

/** For a team's coder: logs in and comes back here, where their team studies are listed. */
function LogInCard() {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">Coding in a team? Log in to see your team studies.</p>
      <Button type="button" variant="outline" onClick={() => window.location.assign(coderLoginUrl())}>
        Log in
      </Button>
    </div>
  );
}

function StudyCard({ entry }: { entry: StudyEntry }) {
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
