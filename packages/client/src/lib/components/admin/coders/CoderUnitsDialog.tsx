import { useState } from "react";
import { coderLabel, signsIn, type CoderResponse, type DistributionMode } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { CODER_UNITS_LABELS } from "../../../admin/join";
import { useCoderMutations } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const WAYS: DistributionMode[] = ["all", "divided", "own"];

/**
 * Changes how a coder gets units (contracts `CodersUpdateSchema`): all
 * units, units that still need coders, or the units of their set (only a
 * coder who signs in can have one). It applies at once.
 */
export function CoderUnitsDialog({
  client,
  coder,
  onClose,
}: {
  client: ResearcherApi;
  coder: CoderResponse;
  onClose: () => void;
}) {
  const { change } = useCoderMutations(client);
  const [way, setWay] = useState<DistributionMode>(coder.distribution);
  const canHaveSet = signsIn(coder.joinedBy);
  const save = () => change.mutate({ coders: [coder.coder], distribution: way }, { onSuccess: onClose });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>How {coderLabel(coder)} gets units</DialogTitle>
          <DialogDescription>This applies at once, without a deploy. Answers given stay.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="How they get units" className="flex flex-col gap-2 text-sm">
          {WAYS.map((mode) => {
            const off = mode === "own" && !canHaveSet;
            return (
              <label key={mode} className="flex items-start gap-2">
                <input
                  type="radio"
                  name="coder-units"
                  className="mt-1"
                  checked={way === mode}
                  disabled={off}
                  onChange={() => setWay(mode)}
                />
                <span>
                  {CODER_UNITS_LABELS[mode]}
                  {off && <span className="block text-xs text-muted-foreground">Only for coders who sign in.</span>}
                </span>
              </label>
            );
          })}
        </div>
        {change.isError && <p className="text-xs text-destructive">{change.error.message}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={way === coder.distribution || change.isPending} onClick={save}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
