import { useState } from "react";
import { coderLabel, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCoderMutations } from "../../../admin/queries";
import { useDefaultMax } from "./useAssignDraft";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * "Set a custom max" for coders (units divided automatically): the most
 * units each gets, in place of the default, or the default again. Applies at
 * once: it is stored on the coder.
 */
export function MaxUnitsDialog({
  client,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  coders: CoderResponse[];
  onClose: () => void;
}) {
  const { change } = useCoderMutations(client);
  const fallback = useDefaultMax(client);
  const [text, setText] = useState(String(coders[0]?.maxUnits ?? fallback ?? ""));
  const max = Number(text);
  const valid = Number.isInteger(max) && max > 0;
  const save = (maxUnits: number | null) =>
    change.mutate({ coders: coders.map((c) => c.coder), maxUnits }, { onSuccess: onClose });
  const who = coders.length === 1 ? coderLabel(coders[0]!) : `${coders.length} coders`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Max units for {who}</DialogTitle>
          <DialogDescription>
            The most units {coders.length === 1 ? "this coder gets" : "each of them gets"} per part, in place of the
            default ({fallback ?? "no limit"}). It applies at once.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) save(max);
          }}
        >
          <label className="flex items-center gap-2 font-medium">
            Max units
            <Input type="number" min={1} className="h-8 w-24" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          {change.isError && <p className="text-xs text-destructive">{change.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={change.isPending} onClick={() => save(null)}>
              Use the default
            </Button>
            <Button type="submit" disabled={!valid || change.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
