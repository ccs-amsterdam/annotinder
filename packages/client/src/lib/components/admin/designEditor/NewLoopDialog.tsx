import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useUnitsQuery } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { DesignDraft } from "./useDesignDraft";
import { ItemEditForm } from "./ItemPanel";

/**
 * A unit block was just added, and the study has units: asks first how a
 * unit is shown to coders, with the block's layout form. (Without units
 * the block's units section says so, with the way to the Units page.)
 */
export function NewLoopDialog({ client, draft }: { client: ResearcherApi; draft: DesignDraft }) {
  const units = useUnitsQuery(client).data;
  // While the new layout is still the selected item (without units, the researcher may move on)
  const layout = draft.newLoopLayout !== null && draft.selected === draft.newLoopLayout ? draft.selectedItem : null;
  if (!units?.length || !layout) return null;
  const close = draft.closeNewLoop;
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>How coders see a unit</DialogTitle>
          <DialogDescription>
            First decide how a unit is shown to coders: which fields, and where. You can change this later, and show the
            unit differently for later questions (add How the unit looks there).
          </DialogDescription>
        </DialogHeader>
        <ItemEditForm client={client} draft={draft} item={layout} readOnly={false} />
        <div className="flex justify-end">
          <Button onClick={close}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
