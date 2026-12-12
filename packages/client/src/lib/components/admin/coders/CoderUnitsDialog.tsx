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
 * Changes how coders get units (contracts `CodersUpdateSchema`): all
 * units, units that still need coders, or the units of their set (only
 * coders who sign in can have one). It applies at once. It starts on their
 * way when they share one.
 */
export function CoderUnitsDialog({
  client,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  coders: CoderResponse[];
  onClose: () => void;
}) {
  const { change } = useCoderMutations(client);
  const ways = new Set(coders.map((c) => c.distribution));
  const [way, setWay] = useState<DistributionMode | null>(ways.size === 1 ? coders[0]!.distribution : null);
  const canHaveSet = coders.every((c) => signsIn(c.joinedBy));
  const unchanged = way === null || coders.every((c) => c.distribution === way);
  const save = () =>
    way && change.mutate({ coders: coders.map((c) => c.coder), distribution: way }, { onSuccess: onClose });
  const one = coders.length === 1;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>How {one ? `${coderLabel(coders[0]!)} gets` : `${coders.length} coders get`} units</DialogTitle>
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
          <Button type="button" disabled={unchanged || change.isPending} onClick={save}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
