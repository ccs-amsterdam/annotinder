import { useEffect, useMemo, useState } from "react";
import { CoderApiError } from "../../api/httpCoderApi";
import { redeemContinue, type CoderSessionScope } from "../../session/coderSession";
import { CodingScreen } from "./CodingScreen";
import { LoadingScreen, SessionNotice } from "./SessionNotice";
import type { StudyRunnerProps } from "./types";

interface GateSession {
  ready: boolean;
  /** Bumped to start over with a fresh coding screen (a new session). */
  generation: number;
  newSession: boolean;
  /** A researcher of the study chose to code anyway (docs/coder-identity.md §5). */
  researcherCodes: boolean;
  /** A signed-in person chose to start anonymously (plan §2.4). */
  anonymousStart: boolean;
  error: string | null;
}

/**
 * Gets the session ready before coding starts: redeems a continue link (the
 * server adds this device to the session), and starts a new session on
 * request. The server finds the session by the device cookie, set on the
 * first visit. See docs/coder-identity.md §4.
 */
export function CoderSessionGate(props: StudyRunnerProps) {
  const { baseUrl, linkSecret, continueToken, onContinueRedeemed, newSession = false } = props;
  const scope = useMemo<CoderSessionScope>(() => ({ baseUrl, linkSecret }), [baseUrl, linkSecret]);
  const [session, setSession] = useState<GateSession>(() => ({
    ready: !continueToken,
    generation: 0,
    newSession,
    researcherCodes: false,
    anonymousStart: false,
    error: null,
  }));

  useEffect(() => {
    if (!continueToken) return;
    let cancelled = false;
    redeemContinue(scope, continueToken)
      .then(() => {
        if (cancelled) return;
        setSession((s) => ({ ...s, ready: true }));
        onContinueRedeemed?.();
      })
      .catch((err: unknown) => {
        if (!cancelled) setSession((s) => ({ ...s, error: continueError(err) }));
      });
    return () => {
      cancelled = true;
    };
  }, [continueToken, scope, onContinueRedeemed]);

  if (session.error) return <ContinueLinkError error={session.error} />;
  if (!session.ready) return <LoadingScreen />;

  // The server moves this device to a new session on the first request.
  const startNewSession = () => setSession((s) => ({ ...s, generation: s.generation + 1, newSession: true }));
  // The first request starts the session, marked as a researcher's.
  const codeAnyway = () => setSession((s) => ({ ...s, generation: s.generation + 1, researcherCodes: true }));
  // The first request starts the session, not linked to the account that is signed in.
  const startAnonymous = () => setSession((s) => ({ ...s, generation: s.generation + 1, anonymousStart: true }));

  return (
    <CodingScreen
      key={session.generation}
      {...props}
      newSession={session.newSession}
      onStartNewSession={startNewSession}
      researcherCodes={session.researcherCodes}
      onCodeAnyway={codeAnyway}
      anonymousStart={session.anonymousStart}
      onStartAnonymous={startAnonymous}
    />
  );
}

/** Why a continue link can't be used: an unknown one in plain words, else the server's message. */
function continueError(err: unknown): string {
  if (err instanceof CoderApiError && err.code === "continue_invalid")
    return 'This link doesn\'t work (any more). Get a new one on the device where you started: open "Continue on another device" (top right) there.';
  return err instanceof Error ? err.message : String(err);
}

function ContinueLinkError({ error }: { error: string }) {
  return (
    <SessionNotice title="This link can't be used">
      <p>{error}</p>
    </SessionNotice>
  );
}
