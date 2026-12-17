import { useEffect, useState, type ComponentType } from "react";
import { claimLinkPath, type StudyContact } from "@annotinder/contracts";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CoderApiError } from "../../api/httpCoderApi";
import { coderLoginUrl, logInWithAnotherAccount } from "../../session/coderSession";
import { CoderElsewhere } from "./CoderElsewhere";
import { JoinScreen } from "./JoinScreen";
import { ResearcherLink } from "./ResearcherLink";
import { useLoginAvailable } from "./hooks";
import { LoadingScreen, SessionNotice } from "./SessionNotice";

// The errors a coder can run into (the server's error codes, contracts
// `CoderErrorCode`): what the coding screen shows instead of a question.
// Blocked and paused aren't errors: the study is closed for the coder
// (ClosedNotice.tsx).

interface SessionErrorProps {
  error: string | null;
  errorCode: string | null;
  /** With `researcher_link`: the study, for its preview. */
  errorStudyId?: number | null;
  onRetry: () => void;
  /** The server refused a finished unit's answers: back to that unit, to answer again. Not offered without. */
  onBackToUnit?: () => void;
  onStartNewSession: () => void;
  /** With `anonymous_start`: the address the coder is signed in with. */
  errorEmail?: string | null;
  /** With `coder_has_session`: the study's contact person. */
  errorContact?: StudyContact | null;
  /** A researcher of the study codes on a link without sign-in anyway. */
  onCodeAnyway: () => void;
  /** A signed-in person starts on a link without sign-in, anonymously. */
  onStartAnonymous?: () => void;
  baseUrl: string;
  linkSecret?: string;
}

/** The notice for each error code that has its own. */
const ERROR_NOTICES: Record<string, ComponentType<SessionErrorProps>> = {
  coder_has_session: ({ onStartNewSession, errorContact }) => (
    <CoderElsewhere contact={errorContact ?? null} onStartNewSession={onStartNewSession} />
  ),
  researcher_link: ({ errorStudyId, onCodeAnyway }) => (
    <ResearcherLink studyId={errorStudyId ?? null} onCodeAnyway={onCodeAnyway} />
  ),
  anonymous_start: AnonymousStartNotice,
  join_required: JoinNotice,
  claim_link: ClaimLinkNotice,
  claim_device: DeviceClaimNotice,
  coder_left: CoderLeftNotice,
  auth_required: LoginNotice,
  email_not_allowed: EmailNotAllowedNotice,
  no_units_yet: NoUnitsYetNotice,
  link_not_found: LinkNotice,
  coder_session_limit: LinkNotice,
  link_revoked: LinkNotice,
  study_full: LinkNotice,
  link_inactive: LinkNotice,
  url_param_missing: IncompleteLinkNotice,
  url_param_invalid: IncompleteLinkNotice,
};

/** A session that failed to load or save: the notice for its error code, else the message with Retry. */
export function SessionErrorScreen(props: SessionErrorProps) {
  // A code comes from the server: only the table's own entries count (not `constructor`)
  const code = props.errorCode ?? "";
  const Notice = Object.hasOwn(ERROR_NOTICES, code) ? ERROR_NOTICES[code] : null;
  if (Notice) return <Notice {...props} />;
  return <UnknownError error={props.error} onRetry={props.onRetry} onBackToUnit={props.onBackToUnit} />;
}

function UnknownError({ error, onRetry, onBackToUnit }: Pick<SessionErrorProps, "error" | "onRetry" | "onBackToUnit">) {
  return (
    <div className="flex h-full min-h-[300px] items-center justify-center p-6">
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-destructive/20 bg-card p-6 text-center shadow-lg">
        <div className="rounded-full bg-destructive/10 p-3 text-destructive">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-lg font-semibold text-foreground">Something went wrong</h3>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {onBackToUnit && (
            <Button type="button" variant="outline" onClick={onBackToUnit}>
              Go back to the unit
            </Button>
          )}
          <Button type="button" onClick={onRetry}>
            Retry
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * A signed-in person on a link without sign-in, before anything is stored:
 * they take part anonymously, and start by confirming that.
 */
function AnonymousStartNotice({ errorEmail, onStartAnonymous }: SessionErrorProps) {
  return (
    <SessionNotice title="You take part anonymously">
      <p>
        You&apos;re signed in as <strong className="text-foreground">{errorEmail}</strong>. This is an anonymous study:
        your account details stay hidden in it.
      </p>
      <Button type="button" className="mt-2" onClick={onStartAnonymous}>
        Start
      </Button>
    </SessionNotice>
  );
}

/** The API's URL and the deployment, from the session's base URL (`…/d/<deployment>`). */
function deploymentOf(baseUrl: string): { apiUrl: string; deployment: string } | null {
  const match = /^(.*)\/d\/([^/]+)\/?$/.exec(baseUrl);
  return match ? { apiUrl: match[1]!, deployment: decodeURIComponent(match[2]!) } : null;
}

/** A team's study the signed-in person hasn't joined yet: the join screen. */
function JoinNotice({ baseUrl, linkSecret, onRetry }: SessionErrorProps) {
  const at = deploymentOf(baseUrl);
  if (!at) return null;
  return <JoinScreen apiUrl={at.apiUrl} request={{ deployment: at.deployment, link: linkSecret }} onJoined={onRetry} />;
}

/** The link is a claim link (a coder's personal link from before is): its page. */
function ClaimLinkNotice({ baseUrl, linkSecret }: SessionErrorProps) {
  const at = deploymentOf(baseUrl);
  const target = at && linkSecret ? claimLinkPath(at.deployment, linkSecret) : null;
  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);
  return <LoadingScreen />;
}

/**
 * This device's session is of a team's coder the researchers haven't
 * linked to an account: the person signs in, and joins as that coder.
 */
function DeviceClaimNotice({ baseUrl, onRetry }: SessionErrorProps) {
  const [refused, setRefused] = useState<unknown>(null);
  const at = deploymentOf(baseUrl);
  if (!at) return null;
  if (refused instanceof CoderApiError && refused.code === "auth_required") return <ClaimSignIn />;
  if (refused)
    return (
      <SessionNotice title="This study can't be opened">
        <p>{refused instanceof Error ? refused.message : String(refused)}</p>
      </SessionNotice>
    );
  const onProblem = (err: unknown) => setRefused(err ?? "Something went wrong");
  return (
    <JoinScreen
      apiUrl={at.apiUrl}
      request={{ deployment: at.deployment }}
      deviceClaim={baseUrl}
      onJoined={onRetry}
      onProblem={onProblem}
    />
  );
}

/** Signing in to go on with this device's session. */
function ClaimSignIn() {
  return (
    <SessionNotice title="Sign in to go on">
      <p>
        You coded in this study on this device. It now asks you to sign in: your answers so far stay with you. Sign in
        with the account you want to code with.
      </p>
      <Button type="button" className="mt-2" onClick={() => window.location.assign(coderLoginUrl())}>
        Sign in
      </Button>
    </SessionNotice>
  );
}

/** A coder who left the study: they don't code in it any more. */
function CoderLeftNotice() {
  return (
    <SessionNotice title="You left this study">
      <p>You don&apos;t code in it any more. Your other studies are on your Code page.</p>
      <Button type="button" variant="outline" className="mt-2" onClick={() => window.location.assign("/code")}>
        Go to Code
      </Button>
    </SessionNotice>
  );
}

function EmailNotAllowedNotice() {
  return (
    <SessionNotice title="This email address has no access to this study">
      <p>
        The researchers gave this study to specific email addresses, and the account you are signed in with isn&apos;t
        one of them.
      </p>
      <p>If you were given it with another email address, sign in with that account.</p>
      <Button type="button" variant="outline" className="mt-2" onClick={() => void logInWithAnotherAccount()}>
        Sign in with another account
      </Button>
    </SessionNotice>
  );
}

/** A team's coder (just signed up, or added) whose units the researchers give, before they gave any. */
function NoUnitsYetNotice({ onRetry }: SessionErrorProps) {
  return (
    <SessionNotice title="You've joined">
      <p>The researchers haven&apos;t given you units yet. Come back to this link later.</p>
      <Button type="button" variant="outline" className="mt-2" onClick={onRetry}>
        Check again
      </Button>
    </SessionNotice>
  );
}

/** What a coder sees when their link can't start a session, by the server's error code. */
const LINK_NOTICES = new Map<string, { title: string; text: string }>([
  [
    "link_not_found",
    {
      title: "This link doesn't work",
      text: "A study opens from the link the researchers gave you: check that you opened the whole link. If it still doesn't work, contact the researchers.",
    },
  ],
  [
    "link_revoked",
    {
      title: "This link has been withdrawn",
      text: "The researchers no longer accept new coders through this link. If you were sent a new link, use that one.",
    },
  ],
  [
    "study_full",
    {
      title: "This study is full",
      text: "As many people as the researchers planned have already taken part. Thank you for your interest.",
    },
  ],
  [
    "coder_session_limit",
    {
      title: "You can't start another session",
      text: "You have started this study as often as one participant can. Go back to the device or browser where you started it and continue there; if that isn't possible, contact the researchers.",
    },
  ],
  [
    "link_inactive",
    {
      title: "This link is no longer active",
      text: "The researchers no longer use this link for new coders. If you were sent a new link, use that one.",
    },
  ],
]);

/** A link that can't start a session. */
function LinkNotice({ errorCode }: SessionErrorProps) {
  const notice = LINK_NOTICES.get(errorCode ?? "");
  if (!notice) return null;
  return (
    <SessionNotice title={notice.title}>
      <p>{notice.text}</p>
    </SessionNotice>
  );
}

function IncompleteLinkNotice({ error }: SessionErrorProps) {
  return (
    <SessionNotice title="This link is incomplete">
      <p>{error}.</p>
      <p>
        Check that you opened the whole link you were given. If you came from a panel or another website, go back and
        follow its link again; if that doesn&apos;t help, contact the researchers.
      </p>
    </SessionNotice>
  );
}

/** A link that needs a login (docs/coder-identity.md §5). */
function LoginNotice() {
  const available = useLoginAvailable();
  return (
    <SessionNotice title="This study asks you to sign in">
      <p>
        Sign in before you start. Your answers are then kept with your account: sign in again to continue later, on any
        device. If the researchers gave you this study by email address, use that address.
      </p>
      {available === false ? (
        <p>This server doesn&apos;t offer a sign-in, though. Please contact the researchers.</p>
      ) : (
        <Button
          type="button"
          className="mt-2"
          disabled={available === null}
          onClick={() => window.location.assign(coderLoginUrl())}
        >
          Sign in
        </Button>
      )}
    </SessionNotice>
  );
}
