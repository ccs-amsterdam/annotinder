import { useState } from "react";
import type { TeamStudy } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { StudyEntry } from "../../lib/session/studies";
import { StudyCard } from "./StudyCard";
import type { Team } from "./useTeam";

/**
 * The coder's team studies: each to open, with its researchers and a way
 * to leave it (and to ask for their data to be deleted); joined studies
 * with nothing to open yet; the studies they left, with where a deletion
 * stands.
 */
export function TeamStudiesTab({ entries, team }: { entries: StudyEntry[]; team: Team }) {
  const studies = team.overview?.studies ?? [];
  const left = studies.filter((s) => s.leftAt);
  // Joined, but nothing to open yet (no units of their own)
  const waiting = studies.filter((s) => !s.leftAt && !entries.some((e) => e.deployment === s.deployment));
  if (entries.length === 0 && studies.length === 0)
    return <p className="mt-4 text-sm text-muted-foreground">No team studies yet.</p>;
  return (
    <section className="mt-4" aria-label="Your team studies">
      <ul className="flex flex-col gap-3">
        {entries.map((entry) => {
          const joined = studies.find((s) => s.deployment === entry.deployment && !s.leftAt);
          return (
            <li key={entry.deployment} className="flex flex-col gap-1.5">
              <StudyCard entry={entry} />
              {joined && <JoinedStudy study={joined} team={team} />}
            </li>
          );
        })}
        {waiting.map((study) => (
          <li key={study.deployment} className="flex flex-col gap-1.5">
            <StudyLine study={study} status="No units yet" />
            <JoinedStudy study={study} team={team} />
          </li>
        ))}
        {left.map((study) => (
          <li key={study.deployment}>
            <StudyLine study={study} status={`Left${study.deletion ? ` · ${DELETION[study.deletion]}` : ""}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Under a joined study's card: its researchers, and Leave. */
function JoinedStudy({ study, team }: { study: TeamStudy; team: Team }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted-foreground">
      <Researchers study={study} />
      <LeaveButtons study={study} team={team} />
    </div>
  );
}

function Researchers({ study }: { study: TeamStudy }) {
  if (study.researchers.length === 0) return null;
  return (
    <span className="min-w-0 flex-1">
      With{" "}
      {study.researchers
        .map((r) => `${r.name ?? r.email ?? `user ${r.userId}`}${r.contact ? " (contact person)" : ""}`)
        .join(", ")}
    </span>
  );
}

type Leaving = { deleteData: boolean } | null;

function LeaveButtons({ study, team }: { study: TeamStudy; team: Team }) {
  const [leaving, setLeaving] = useState<Leaving>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const title = study.title ?? "this study";
  const confirm = (deleteData: boolean) => {
    setLeaving(null);
    team.leave(study.deployment, deleteData).catch((err: unknown) => setFailed(String(err)));
  };
  return (
    <span className="ml-auto flex flex-wrap gap-1">
      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setLeaving({ deleteData: false })}>
        Leave
      </Button>
      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setLeaving({ deleteData: true })}>
        Leave and ask to delete my data
      </Button>
      {failed && <span className="text-destructive">{failed}</span>}
      {leaving && (
        <ConfirmDialog
          title={`Leave ${title}?`}
          text={
            leaving.deleteData
              ? "You stop coding in it, and the researchers are asked to delete your answers."
              : "You stop coding in it. Your answers stay in the study."
          }
          confirmLabel={leaving.deleteData ? "Leave and ask to delete" : "Leave"}
          destructive
          onConfirm={() => confirm(leaving.deleteData)}
          onCancel={() => setLeaving(null)}
        />
      )}
    </span>
  );
}

const DELETION = { requested: "Deletion asked", done: "Deleted" } as const;

/** A study without a link to open: its title and where it stands. */
function StudyLine({ study, status }: { study: TeamStudy; status: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3">
      <p className="min-w-0 flex-1 truncate font-medium">{study.title ?? "Untitled study"}</p>
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{status}</span>
    </div>
  );
}
