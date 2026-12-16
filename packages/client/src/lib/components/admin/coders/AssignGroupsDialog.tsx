import { useState } from "react";
import type { SetGroupResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DivideUnitsForm } from "../units/divide/DivideUnitsDialog";

/**
 * (Re)assign groups: make them from a column of the units (on the Units
 * page), or divide the units into groups here, with the Units page's
 * "Make groups" (`DivideUnitsForm`): by a list of group names or a number
 * of groups, how many groups each unit is in, optionally ordered and
 * stratified by columns. Test units are for every group.
 */
export function AssignGroupsDialog({
  client,
  groupSets,
  onOpenUnits,
  onClose,
}: {
  client: ResearcherApi;
  groupSets: SetGroupResponse[];
  onOpenUnits: () => void;
  onClose: () => void;
}) {
  const [way, setWay] = useState<"import" | "divide">("divide");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{groupSets.length > 0 ? "Reassign groups" : "Assign groups"}</DialogTitle>
          <DialogDescription>Each group of a group set gets its own units; a coder gets one group.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="How" className="flex flex-col gap-1 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="assign-way" checked={way === "divide"} onChange={() => setWay("divide")} />
            Divide the units into groups
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="assign-way" checked={way === "import"} onChange={() => setWay("import")} />
            Make them from a column of the units
          </label>
        </div>
        {way === "import" ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">
              On the Units page, <i>Create special set… → From a column</i>, into a group set: each unit&apos;s groups (
              <span className="font-mono">a</span> or <span className="font-mono">[&quot;a&quot;,&quot;b&quot;]</span>;
              empty: for every group).
            </p>
            <Button
              className="self-start"
              variant="outline"
              onClick={() => {
                onClose();
                onOpenUnits();
              }}
            >
              Open Units
            </Button>
          </div>
        ) : (
          <DivideUnitsForm client={client} target="groups" from={{ groupSet: groupSets[0]?.name }} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}
