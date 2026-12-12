import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useUnitsQuery } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { DesignDraft } from "./useDesignDraft";
import { ItemEditForm } from "./ItemPanel";

/**
 * A unit loop was just added: without units, says the loop needs them
 * (with the way to the Units page); with units, asks first how a unit is
 * shown to coders, with the loop's layout form.
 */
export function NewLoopDialog({
  client,
  draft,
  onOpenUnits,
}: {
  client: ResearcherApi;
  draft: DesignDraft;
  onOpenUnits?: () => void;
}) {
  const units = useUnitsQuery(client).data;
  const layout = draft.newLoopLayout !== null ? draft.selectedItem : null;
  if (draft.newLoopLayout === null || units === undefined || !layout) return null;
  const close = draft.closeNewLoop;
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
        {units.length === 0 ? (
          <NeedsUnits onOpenUnits={onOpenUnits} onClose={close} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>How coders see a unit</DialogTitle>
              <DialogDescription>
                First decide how a unit is shown to coders: which fields, and where. You can change this later, and show
                the unit differently for later questions (add How the unit looks there).
              </DialogDescription>
            </DialogHeader>
            <ItemEditForm client={client} draft={draft} item={layout} readOnly={false} />
            <div className="flex justify-end">
              <Button onClick={close}>Done</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The study has no units yet: a unit loop has nothing to show. */
function NeedsUnits({ onOpenUnits, onClose }: { onOpenUnits?: () => void; onClose: () => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>These unit questions need units</DialogTitle>
        <DialogDescription>
          Unit questions show coders the study&apos;s units, one at a time: the texts, images or other items they code.
          This study has no units yet. Upload them on the Units page; the unit questions stay here.
        </DialogDescription>
      </DialogHeader>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Later
        </Button>
        {onOpenUnits && (
          <Button
            onClick={() => {
              onClose();
              onOpenUnits();
            }}
          >
            Open Units
          </Button>
        )}
      </div>
    </>
  );
}
