import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMenuKeys } from "../keyboard/hooks";
import { LinkWithCopy } from "./studyRunner/userMenu/LinkWithCopy";

/** The coder ticks that they want their answers deleted before they can ask (the dialog and the deletion page). */
export function WantDeletedCheckbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm text-foreground">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />I want my answers deleted
    </label>
  );
}

/** What a request for deletion means, on the end screen and the deletion page. */
export const DELETION_TERMS =
  "The researchers get a request to delete all your answers to this study. They decide on it: they may already have downloaded the answers, or need them under the terms of the study (for instance when you were paid for taking part).";

/**
 * The deletion link of a session that ended (docs/coder-identity.md §8): to
 * copy and keep, or to ask for deletion now. Deletion is a request the
 * researchers decide on.
 */
export function DeletionLinkDialog({
  open,
  url,
  requested,
  onAskNow,
  onClose,
}: {
  open: boolean;
  /** The deletion link (`deletionUrl`). */
  url: string;
  /** The coder asked for deletion already. */
  requested: boolean;
  onAskNow: () => Promise<void>;
  onClose: () => void;
}) {
  useMenuKeys(open);
  const asking = useAsking(onAskNow);
  const [wanted, setWanted] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md text-left">
        <DialogHeader>
          <DialogTitle>Your deletion link</DialogTitle>
          <DialogDescription>
            With this link you can ask for your answers to be deleted, now or later.
          </DialogDescription>
        </DialogHeader>
        <LinkWithCopy url={url} label="Deletion link" />
        <p className="text-sm text-foreground">{DELETION_TERMS}</p>
        {requested ? (
          <p role="status" className="text-sm font-medium text-foreground">
            Your request was sent to the researchers.
          </p>
        ) : (
          <WantDeletedCheckbox checked={wanted} onChange={setWanted} />
        )}
        {asking.error && <p className="text-sm text-destructive">{asking.error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {!requested && (
            <Button disabled={asking.busy || !wanted} onClick={asking.ask}>
              Ask now
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Asking for deletion: underway, or why it failed. */
function useAsking(onAskNow: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = () => {
    setBusy(true);
    setError(null);
    onAskNow()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  return { busy, error, ask };
}
