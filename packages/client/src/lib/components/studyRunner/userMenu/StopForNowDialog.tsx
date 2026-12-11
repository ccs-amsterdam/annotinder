import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ContinueApi } from "../../../api/httpCoderApi";
import { continueUrl } from "../../../session/coderSession";
import { LinkWithCopy } from "./LinkWithCopy";

/** How the coder gets back in: by signing in, or with the session's continue link (null: neither, a preview). */
export type WayBack = { signIn: true } | { signIn: false; continueApi: ContinueApi } | null;

/**
 * Stop for now: the answers are saved, and how to continue later. A coder
 * who signs in does so on any device; a coder who joined by a link gets
 * their continue link, to copy.
 */
export function StopForNowDialog({
  open,
  wayBack,
  onClose,
  onClosed,
}: {
  open: boolean;
  wayBack: WayBack;
  onClose: () => void;
  /** After closing, instead of the dialog's own focus handling. */
  onClosed: (event: Event) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md" onCloseAutoFocus={onClosed}>
        <DialogHeader>
          <DialogTitle>Stop for now</DialogTitle>
          <DialogDescription>Your answers are saved as you go. You can simply close this page.</DialogDescription>
        </DialogHeader>
        {wayBack?.signIn === true && <p className="text-sm text-foreground">Sign in on any device to continue.</p>}
        {wayBack?.signIn === false && <ContinueLater continueApi={wayBack.continueApi} />}
        <DialogFooter>
          <Button onClick={onClose}>OK</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** For a coder who joined by a link: this browser continues by itself, another device with the continue link. */
function ContinueLater({ continueApi }: { continueApi: ContinueApi }) {
  const link = useContinueLink(continueApi);
  return (
    <div className="space-y-2 text-sm text-foreground">
      <p>
        To continue later, open the same link again <strong>on this device, in this browser</strong>: you continue where
        you left off.
      </p>
      <p>To continue later on another device, copy this link and open it there:</p>
      {link.error && <p className="text-xs text-destructive">{link.error}</p>}
      {!link.error && link.token === null && <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />}
      {link.token !== null && <LinkWithCopy url={continueUrl(link.token)} label="Continue link" />}
      <p className="text-xs text-muted-foreground">
        Anyone with this link can continue your work, so don&apos;t share it.
      </p>
    </div>
  );
}

/** The session's continue link, asked for when the dialog shows it. */
function useContinueLink(continueApi: ContinueApi): { token: string | null; error: string | null } {
  const [link, setLink] = useState<{ token: string | null; error: string | null }>({ token: null, error: null });
  useEffect(() => {
    let cancelled = false;
    continueApi
      .getContinueLink()
      .then(({ token }) => !cancelled && setLink({ token, error: null }))
      .catch((err: unknown) => {
        if (!cancelled) setLink({ token: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [continueApi]);
  return link;
}
