import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CoderApiError, claimRequest } from "../lib/api/httpCoderApi";
import { coderLoginUrl } from "../lib/session/coderSession";

/** Where the claim stands: checking the link, signing in first, ready to join, joining, or a problem (its message). */
type Claim =
  | { step: "checking" }
  | { step: "sign_in" }
  | { step: "invalid" }
  | { step: "ready"; title: string | null; failed?: string }
  | { step: "joining"; title: string | null }
  | { step: "no_link" };

/**
 * A claim link's page (`/code/<deployment>/join?key=<token>`,
 * docs/coder-identity.md §5): after signing in, the person joins the study
 * as the coder the researchers made the link for. Nothing happens before
 * they choose Join.
 */
export function ClaimPage({ deployment, apiUrl, token }: { deployment: string; apiUrl: string; token?: string }) {
  const [claim, setClaim] = useState<Claim>(token ? { step: "checking" } : { step: "invalid" });
  useEffect(() => {
    if (!token) return;
    claimRequest(apiUrl, "checkClaim", { deployment, token }).then(
      ({ title }) => setClaim({ step: "ready", title }),
      (err: unknown) => setClaim(problemOf(err)),
    );
  }, [apiUrl, deployment, token]);

  const join = (title: string | null) => {
    setClaim({ step: "joining", title });
    claimRequest(apiUrl, "claim", { deployment, token: token! }).then(
      ({ link }) =>
        link
          ? window.location.assign(`/code/${deployment}?link=${encodeURIComponent(link)}`)
          : setClaim({ step: "no_link" }),
      (err: unknown) => {
        const problem = problemOf(err);
        setClaim(problem.step === "ready" ? { ...problem, title } : problem);
      },
    );
  };

  if (claim.step === "checking") return <Page title="Opening the link…" />;
  if (claim.step === "invalid")
    return (
      <Page title="This link doesn't work">
        <p>It was used, replaced or is too old. Ask the researchers for a new one.</p>
      </Page>
    );
  if (claim.step === "sign_in")
    return (
      <Page title="Sign in to join">
        <p>The researchers invited you to code in a study. Sign in with the account you want to code with.</p>
        <Button type="button" className="mt-2" onClick={() => window.location.assign(coderLoginUrl())}>
          Sign in
        </Button>
      </Page>
    );
  if (claim.step === "no_link")
    return (
      <Page title="You've joined">
        <p>The study doesn&apos;t take coders yet. You&apos;ll find it on your Code page once it does.</p>
      </Page>
    );
  return (
    <Page title={`You're joining ${claim.title ?? "this study"} as a coder`}>
      <p>You code with the account you&apos;re signed in with.</p>
      {claim.step === "ready" && claim.failed && <p className="text-destructive">{claim.failed}</p>}
      <Button type="button" className="mt-2" disabled={claim.step === "joining"} onClick={() => join(claim.title)}>
        Join
      </Button>
    </Page>
  );
}

/** What a refusal means here: sign in first, a link that doesn't work, or (otherwise) a message by the Join button. */
function problemOf(err: unknown): Claim {
  if (err instanceof CoderApiError && err.code === "auth_required") return { step: "sign_in" };
  if (err instanceof CoderApiError && err.code === "claim_invalid") return { step: "invalid" };
  return { step: "ready", title: null, failed: err instanceof Error ? err.message : String(err) };
}

function Page({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground shadow-lg">
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
        {children}
      </div>
    </main>
  );
}
