import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { RecruiterView } from "@annotinder/contracts";
import { loadRecruiterView } from "../lib/api/recruiterView";
import { RecruiterEndings, RecruiterLinks, RecruiterParams } from "../lib/components/recruiter/RecruiterLinks";
import { RecruiterProgress } from "../lib/components/recruiter/RecruiterProgress";

type Loaded = RecruiterView | "not found" | "failed" | null;

/**
 * The recruiter page (`/recruit/<publicId>#<secret>`, contracts
 * recruiter.ts): read-only, for whoever recruits the participants of a
 * crowd's study, who come by its link without signing in. The secret is the URL's fragment.
 */
export function RecruiterPage({ apiUrl, publicId, secret }: { apiUrl: string; publicId: string; secret: string }) {
  const [view, setView] = useState<Loaded>(null);
  const load = useCallback(() => {
    loadRecruiterView(apiUrl, publicId, secret).then(
      (loaded) => setView(loaded ?? "not found"),
      () => setView("failed"),
    );
  }, [apiUrl, publicId, secret]);
  useEffect(load, [load]);

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      {view === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : view === "not found" ? (
        <Message title="Nothing here">
          This page doesn&apos;t exist, or its address has changed. Ask the researchers for the current one.
        </Message>
      ) : view === "failed" ? (
        <Message title="This page could not be loaded">Try again in a moment.</Message>
      ) : (
        <RecruiterPageView view={view} publicId={publicId} onRefresh={load} />
      )}
    </main>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="font-heading text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{children}</p>
    </>
  );
}

/** The page's content: the study, its link and URL parameters, where participants end, and the counts. */
function RecruiterPageView({
  view,
  publicId,
  onRefresh,
}: {
  view: RecruiterView;
  publicId: string;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Recruiting for</p>
        <h1 className="font-heading text-2xl font-bold tracking-tight">{view.title ?? "A study"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{statusLine(view)}</p>
      </header>
      <RecruiterLinks view={view} publicId={publicId} />
      {view.params.length > 0 && <RecruiterParams params={view.params} />}
      {view.endings.length > 0 && <RecruiterEndings endings={view.endings} />}
      <RecruiterProgress view={view} onRefresh={onRefresh} />
    </div>
  );
}

function statusLine(view: RecruiterView): string {
  if (!view.live) return "Not open: participants can't start right now.";
  if (!view.links.some((l) => l.open)) return "Closed: the link takes no new participants.";
  return "Open: participants can start.";
}
