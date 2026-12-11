import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConfirm } from "../../../hooks/useConfirm";
import type { DesignDraft } from "./useDesignDraft";

/**
 * Someone else saved the draft while it was edited here: save these edits
 * over theirs, or (with `onReload`) throw them away and load theirs.
 */
export function SaveConflictDialog({ draft, onReload }: { draft: DesignDraft; onReload?: () => void }) {
  const confirm = useConfirm();
  const { conflict } = draft;
  const discardMine = async () => {
    const yes = await confirm({
      title: "Throw away your unsaved changes and load the saved draft?",
      confirmLabel: "Load the saved draft",
      destructive: true,
    });
    if (yes) onReload?.();
  };
  return (
    <Dialog open={conflict !== null} onOpenChange={(open) => !open && draft.dismissConflict()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Someone else saved a draft</DialogTitle>
          <DialogDescription>
            {conflict?.updatedBy ?? "Someone"} saved it at{" "}
            {conflict ? new Date(conflict.updated).toLocaleTimeString() : ""}, while you were editing. Saving yours
            replaces their changes.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          {onReload && (
            <Button variant="outline" onClick={discardMine}>
              Discard mine, load theirs
            </Button>
          )}
          <Button onClick={() => void draft.save({ overwrite: true }).catch(() => {})}>Save mine over theirs</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
