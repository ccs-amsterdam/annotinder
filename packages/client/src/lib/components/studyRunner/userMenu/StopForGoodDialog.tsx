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

/**
 * Stop for good, after confirming: the session ends and the answers so far
 * are kept. The end screen then gives the deletion link.
 */
export function StopForGoodDialog({
  open,
  waitingForConnection,
  onStop,
  onClose,
  onClosed,
}: {
  open: boolean;
  /** Saving waits for the connection: stopping waits with it, and the dialog says so. */
  waitingForConnection: boolean;
  onStop: () => Promise<void>;
  onClose: () => void;
  /** After closing, instead of the dialog's own focus handling. */
  onClosed: (event: Event) => void;
}) {
  const [busy, setBusy] = useState(false);
  const stop = async () => {
    setBusy(true);
    try {
      await onStop();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md" onCloseAutoFocus={onClosed}>
        <DialogHeader>
          <DialogTitle>Stop for good?</DialogTitle>
          <DialogDescription>You won&apos;t be able to continue afterwards.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 text-sm text-foreground">
          <p>
            The answers you gave so far are kept, and the researchers can use them. Answers to the item you have open
            now and didn&apos;t finish are not saved.
          </p>
          <p>Afterwards you get a link to ask for your answers to be deleted, to use then or keep for later.</p>
        </div>
        {waitingForConnection && (
          <p role="status" className="text-sm text-muted-foreground">
            Waiting for the connection… You stop as soon as it is back.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void stop()}>
            Stop for good
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
