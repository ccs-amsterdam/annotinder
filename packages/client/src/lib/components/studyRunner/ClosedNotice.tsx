import { Button } from "@/components/ui/button";
import type { ClosedState, SessionEnding } from "../../studyManager/types";
import { TemplateMarkdown } from "../TemplateMarkdown";
import { webRedirect } from "../redirect";
import { SessionNotice } from "./SessionNotice";

/**
 * What shows where the unit or question would be when the study is closed
 * for the coder (docs/coder-identity.md §2, "The study's coders"): the
 * researchers' message to a blocked coder, that the study is paused, that
 * the coder's time to finish is over, or a screen-out's ending (its redirect
 * as a button: a later visit doesn't send the coder on by itself).
 */
export function ClosedNotice({
  closed,
  ending,
  preview,
  onCheckAgain,
}: {
  closed: ClosedState;
  ending: SessionEnding | null;
  preview?: boolean;
  onCheckAgain: () => void;
}) {
  if (closed.access === "blocked") return <BlockedNotice message={closed.message ?? ""} />;
  if (closed.access === "paused") return <PausedNotice onCheckAgain={onCheckAgain} />;
  if (closed.access === "timed_out") return <TimeUpNotice />;
  return <ScreenedOutNotice ending={ending} preview={preview} />;
}

/** The researchers blocked the coder: their message, as they wrote it (plain text). */
function BlockedNotice({ message }: { message: string }) {
  return (
    <SessionNotice>
      <p className="whitespace-pre-line text-foreground">{message}</p>
    </SessionNotice>
  );
}

function PausedNotice({ onCheckAgain }: { onCheckAgain: () => void }) {
  return (
    <SessionNotice title="This study is paused">
      <p>
        The researchers paused it for a while. Anything you answered is saved, and you can continue where you left off
        once it goes on.
      </p>
      <p>Please try again later: open your link again, or check now.</p>
      <Button type="button" variant="outline" className="mt-2" onClick={onCheckAgain}>
        Check again
      </Button>
    </SessionNotice>
  );
}

/** The coder's time to finish is over: nothing to do but leave. */
function TimeUpNotice() {
  return (
    <SessionNotice title="Time's up">
      <p>The time to finish this study is over. Thank you: your answers are saved.</p>
    </SessionNotice>
  );
}

/** Screened out on an earlier visit: the ending's message, and its redirect as a button. */
function ScreenedOutNotice({ ending, preview }: { ending: SessionEnding | null; preview?: boolean }) {
  const redirect = webRedirect(ending?.redirectUrl);
  return (
    <SessionNotice title="Thank you">
      {ending?.message ? (
        <div className="template-markdown">
          <TemplateMarkdown rendered={ending.message} />
        </div>
      ) : (
        <p>This is the end of the study for you.</p>
      )}
      {redirect && (
        <Button asChild className="mt-2">
          <a href={redirect}>{preview ? "Redirect (not followed in a preview)" : "Continue"}</a>
        </Button>
      )}
    </SessionNotice>
  );
}
