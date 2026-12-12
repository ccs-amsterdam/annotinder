import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CoderApiError, requestDeletion } from "../lib/api/httpCoderApi";
import { DELETION_TERMS, WantDeletedCheckbox } from "../lib/components/DeletionLinkDialog";

/** Where the request stands: not sent, being sent, sent, refused for its key, or failed (the message). */
type Request = "idle" | "sending" | "sent" | "invalid" | { failed: string };

/**
 * The deletion page (`/code/<deployment>/delete?key=<deletion key>`): the
 * deletion link a coder got when they stopped for good. Asks the
 * researchers to delete the answers of the key's session; no session is
 * needed, so it works on any device, also much later.
 */
export function CodeDeletionPage({
  deployment,
  apiUrl,
  deletionKey,
}: {
  deployment: string;
  apiUrl: string;
  /** The link's `key`; without one the link is incomplete. */
  deletionKey?: string;
}) {
  const [request, setRequest] = useState<Request>(deletionKey ? "idle" : "invalid");
  const [wanted, setWanted] = useState(false);
  const ask = () => {
    if (!deletionKey) return;
    setRequest("sending");
    requestDeletion(`${apiUrl}/d/${encodeURIComponent(deployment)}`, deletionKey).then(
      () => setRequest("sent"),
      (err: unknown) => setRequest(isInvalidKey(err) ? "invalid" : { failed: messageOf(err) }),
    );
  };

  if (request === "sent")
    return (
      <Page title="Your request was sent to the researchers.">
        <p>They decide on it. If you want to follow up, contact the researchers of this study.</p>
      </Page>
    );
  if (request === "invalid")
    return (
      <Page title="This link doesn't work">
        <p>Check that you opened the whole deletion link you were given.</p>
      </Page>
    );
  return (
    <Page title="Delete your answers">
      <p>{DELETION_TERMS}</p>
      {typeof request === "object" && <p className="text-destructive">{request.failed}</p>}
      <WantDeletedCheckbox checked={wanted} onChange={setWanted} />
      <Button type="button" className="mt-2" disabled={request === "sending" || !wanted} onClick={ask}>
        Ask to delete my answers
      </Button>
    </Page>
  );
}

/** The server doesn't know the key, or refuses it for its form. */
function isInvalidKey(err: unknown): boolean {
  return err instanceof CoderApiError && (err.code === "deletion_key_invalid" || err.status === 400);
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground shadow-lg">
        <h1 className="text-lg font-semibold text-foreground">{title}</h1>
        {children}
      </div>
    </main>
  );
}
