import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Reopen } from "@annotinder/contracts";
import type { SessionEnding } from "../studyManager/types";
import { TemplateMarkdown } from "./TemplateMarkdown";
import { deletionUrl } from "../session/coderSession";
import { DeletionLinkDialog } from "./DeletionLinkDialog";
import { webRedirect } from "./redirect";

/** Seconds before an ending's redirect happens on its own. */
const REDIRECT_DELAY = 3;

/** Asking for the session's answers to be deleted, with its deletion link. */
export interface SessionDeletion {
  /** The session's deletion key: known once the coder stopped for good, or asked for it here. */
  deletionKey: string | null;
  /** The coder asked for their answers to be deleted. */
  requested: boolean;
  /** Gets the deletion key. */
  onLoadKey: () => Promise<void>;
  /** Asks for deletion now. */
  onRequest: () => Promise<void>;
}

interface SessionEndProps {
  /** The `end` item the session ended at; null when the coder simply finished the study. */
  ending: SessionEnding | null;
  /** The coder quit (instead of finishing or reaching an `end` item). */
  quit?: boolean;
  /** What the coder needs to ask for deletion; without it (and in a preview) the option isn't offered. */
  deletion?: SessionDeletion;
  /** Whether the coder can still go back to their answers (after finishing). */
  reopen?: Reopen;
  onReopen?: () => Promise<void>;
  /** In a preview, the redirect is shown but not followed. */
  preview?: boolean;
  /** The coder's overview of their studies (`/code`): linked at the bottom; without it, not. */
  homeUrl?: string;
}

/**
 * The last screen: done, quit, or ended by an `end` item (screened out or
 * complete) with its message and redirect. Coders get their deletion link
 * here (at once after stopping for good), and can go back for a few minutes
 * after finishing (`reopen`; afterwards the session is closed,
 * docs/coder-identity.md §9).
 */
export function SessionEnd({
  ending,
  quit = false,
  deletion,
  reopen = null,
  onReopen,
  preview,
  homeUrl,
}: SessionEndProps) {
  const redirect = webRedirect(ending?.redirectUrl);

  useEffect(() => {
    if (!redirect || preview) return;
    const timer = window.setTimeout(() => window.location.assign(redirect), REDIRECT_DELAY * 1000);
    return () => window.clearTimeout(timer);
  }, [redirect, preview]);

  const screenout = ending?.item.outcome === "screenout";
  return (
    <div className="flex h-full min-h-[300px] items-center justify-center p-6">
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-border bg-card p-8 text-center shadow-lg">
        <div className="rounded-full bg-primary/10 p-4 text-primary">
          {screenout || quit ? <LogOut className="h-10 w-10" /> : <CheckCircle2 className="h-10 w-10" />}
        </div>
        <h2 className="mt-4 text-xl font-bold tracking-tight text-foreground">{endingTitle(ending, quit)}</h2>
        <EndingText ending={ending} quit={quit} />
        {redirect && (
          <Button asChild className="mt-6">
            <a href={redirect}>{preview ? "Redirect (not followed in a preview)" : "Continue"}</a>
          </Button>
        )}
        {reopen && onReopen && <ReopenLine until={reopen.until} onReopen={onReopen} />}
        {deletion && !preview && <DeletionLine deletion={deletion} />}
        {/* Done here: where to go next, unless a redirect takes the coder back (e.g. to a panel) */}
        {!redirect && !preview && (
          <div className="mt-6 flex w-full flex-col items-center gap-2 border-t border-border/60 pt-4 text-sm text-muted-foreground">
            <p>You can close this window now.</p>
            {homeUrl && (
              <a href={homeUrl} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                Go to your studies <ArrowRight className="h-4 w-4" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Asking to delete the answers: opens the session's deletion link, to copy
 * or to ask now. Open at once for a coder who just stopped for good (their
 * key is known). Once asked, says so.
 */
function DeletionLine({ deletion }: { deletion: SessionDeletion }) {
  const { deletionKey, requested, onLoadKey, onRequest } = deletion;
  const [open, setOpen] = useState(deletionKey !== null && !requested);
  const [error, setError] = useState<string | null>(null);
  const show = () => {
    setError(null);
    onLoadKey()
      .then(() => setOpen(true))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };
  return (
    <>
      {requested ? (
        <p className="mt-6 text-xs text-muted-foreground">
          Your request to delete your answers was sent to the researchers.
        </p>
      ) : (
        <button
          type="button"
          onClick={deletionKey === null ? show : () => setOpen(true)}
          className="mt-6 cursor-pointer text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          Ask to delete my answers
        </button>
      )}
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      {deletionKey !== null && (
        <DeletionLinkDialog
          open={open}
          url={deletionUrl(deletionKey)}
          requested={requested}
          onAskNow={onRequest}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** The end screen's title: how the session ended. */
function endingTitle(ending: SessionEnding | null, quit: boolean): string {
  if (quit) return "You stopped this study";
  return ending?.item.outcome === "screenout" ? "Thank you" : "Study Complete!";
}

/** What the end screen says: the `end` item's message, else a text for how the session ended. */
function EndingText({ ending, quit }: { ending: SessionEnding | null; quit: boolean }) {
  if (!quit && ending?.message) {
    return (
      <div className="template-markdown mt-2 text-sm text-muted-foreground">
        <TemplateMarkdown rendered={ending.message} />
      </div>
    );
  }
  return <p className="mt-2 text-sm text-muted-foreground">{endingText(ending, quit)}</p>;
}

function endingText(ending: SessionEnding | null, quit: boolean): string {
  if (quit) return "Thank you for your time.";
  if (ending?.item.outcome === "screenout") return "This is the end of the study for you.";
  return "You've completed all available units. Thank you for your contributions!";
}

/** A time, with its date when it isn't today. */
function whenText(at: Date): string {
  const time = at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (at.toDateString() === new Date().toDateString()) return time;
  return `${at.toLocaleDateString([], { day: "numeric", month: "long" })}, ${time}`;
}

/** Going back to the answers, and until when that is possible (after that the answers are locked). */
function ReopenLine({ until, onReopen }: { until: Date | null; onReopen: () => Promise<void> }) {
  return (
    <div className="mt-4 flex flex-col items-center gap-1 text-sm">
      {until && (
        <p className="text-muted-foreground">
          You can change your answers until {whenText(until)}. After that they are locked.
        </p>
      )}
      <button
        type="button"
        onClick={() => void onReopen()}
        className="cursor-pointer text-primary underline underline-offset-2 hover:text-primary/80"
      >
        Go back to my answers
      </button>
    </div>
  );
}
