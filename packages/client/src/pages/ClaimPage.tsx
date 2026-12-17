import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CoderApiError } from "../lib/api/httpCoderApi";
import { coderLoginUrl } from "../lib/session/coderSession";
import { JoinScreen } from "../lib/components/studyRunner/JoinScreen";

/** Where the claim stands: the join screen, signing in first, a link that doesn't work, or joined without a link yet. */
type Claim = "join" | "sign_in" | "invalid" | "no_link";

/**
 * A claim link's page (`/code/<deployment>/join?key=<token>`,
 * docs/coder-identity.md §5): after signing in, the person sees the join
 * screen and joins as the coder the researchers made the link for.
 */
export function ClaimPage({ deployment, apiUrl, token }: { deployment: string; apiUrl: string; token?: string }) {
  const [claim, setClaim] = useState<Claim>(token ? "join" : "invalid");
  const onJoined = (link: string | null) =>
    link ? window.location.assign(`/code/${deployment}?link=${encodeURIComponent(link)}`) : setClaim("no_link");
  const onProblem = (err: unknown) => {
    if (err instanceof CoderApiError && err.code === "auth_required") setClaim("sign_in");
    else setClaim("invalid");
  };

  if (claim === "join")
    return (
      <Page>
        <JoinScreen apiUrl={apiUrl} request={{ deployment, token }} onJoined={onJoined} onProblem={onProblem} />
      </Page>
    );
  if (claim === "sign_in")
    return (
      <Notice title="Sign in to join">
        <p>The researchers invited you to code in a study. Sign in with the account you want to code with.</p>
        <Button type="button" className="mt-2" onClick={() => window.location.assign(coderLoginUrl())}>
          Sign in
        </Button>
      </Notice>
    );
  if (claim === "no_link")
    return (
      <Notice title="You've joined">
        <p>The study doesn&apos;t take coders yet. You&apos;ll find it on your Code page once it does.</p>
      </Notice>
    );
  return (
    <Notice title="This link doesn't work">
      <p>It was used, replaced or is too old. Ask the researchers for a new one.</p>
    </Notice>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">{children}</main>
  );
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Page>
      <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground shadow-lg">
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
        {children}
      </div>
    </Page>
  );
}
