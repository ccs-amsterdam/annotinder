import type { ReactNode } from "react";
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
 * as a button: a later visit doesn't send the coder on by itself). Below
 * it, the study's contact address if it has one.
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
  const contact = closed.contactEmail && <ContactLine email={closed.contactEmail} />;
  if (closed.access === "blocked") return <BlockedNotice message={closed.message ?? ""} contact={contact} />;
  if (closed.access === "paused") return <PausedNotice onCheckAgain={onCheckAgain} contact={contact} />;
  if (closed.access === "timed_out") return <TimeUpNotice contact={contact} />;
  return <ScreenedOutNotice ending={ending} preview={preview} contact={contact} />;
}

/** Where the coder can write to: the study's contact address. */
function ContactLine({ email }: { email: string }) {
  return (
    <p>
      Questions about this study? Write to <a href={`mailto:${email}`}>{email}</a>.
    </p>
  );
}

/** The researchers blocked the coder: their message, as they wrote it (plain text). */
function BlockedNotice({ message, contact }: { message: string; contact: ReactNode }) {
  return (
    <SessionNotice>
      <p className="whitespace-pre-line text-foreground">{message}</p>
      {contact}
    </SessionNotice>
  );
}

function PausedNotice({ onCheckAgain, contact }: { onCheckAgain: () => void; contact: ReactNode }) {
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
      {contact}
    </SessionNotice>
  );
}

/** The coder's time to finish is over: nothing to do but leave. */
function TimeUpNotice({ contact }: { contact: ReactNode }) {
  return (
    <SessionNotice title="Time's up">
      <p>The time to finish this study is over. Thank you: your answers are saved.</p>
      {contact}
    </SessionNotice>
  );
}

/** Screened out on an earlier visit: the ending's message, and its redirect as a button. */
function ScreenedOutNotice({
  ending,
  preview,
  contact,
}: {
  ending: SessionEnding | null;
  preview?: boolean;
  contact: ReactNode;
}) {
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
      {contact}
    </SessionNotice>
  );
}
