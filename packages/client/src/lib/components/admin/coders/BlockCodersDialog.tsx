import { useState } from "react";
import { coderLabel, DEFAULT_BLOCK_MESSAGE, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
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
import { changedMessage } from "../../../admin/blockMessage";
import { BlockMessageField } from "./BlockMessageField";

/**
 * Blocks coders, at once (docs/coder-identity.md §8): they can't continue,
 * and see the message, which starts as the default text. Their answers stay.
 */
export function BlockCodersDialog({
  client,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  coders: CoderResponse[];
  onClose: () => void;
}) {
  const { change } = useCoderMutations(client);
  const [message, setMessage] = useState(DEFAULT_BLOCK_MESSAGE);
  const block = () =>
    change.mutate(
      { coders: coders.map((c) => c.coder), blocked: true, blockMessage: changedMessage(message) },
      { onSuccess: onClose },
    );
  const who = coders.length === 1 ? coderLabel(coders[0]!) : `${coders.length} coders`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Block {who}?</DialogTitle>
          <DialogDescription>
            They can&apos;t continue, from now on. Their answers stay. They still see this message, and can stop for
            good and ask for their answers to be deleted.
          </DialogDescription>
        </DialogHeader>
        <BlockMessageField value={message} onChange={setMessage} />
        {change.isError && <p className="text-xs text-destructive">{change.error.message}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={change.isPending} onClick={block}>
            Block
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
