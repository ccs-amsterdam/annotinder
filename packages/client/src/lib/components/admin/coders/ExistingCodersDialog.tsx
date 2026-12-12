import { useRef, useState } from "react";
import { DEFAULT_BLOCK_MESSAGE, type CoderChange, type ExistingCoders } from "@annotinder/contracts";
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
import { CHOICES, changeLines, changeTitle, defaultChoice, type ChangedSetting } from "./existingCodersText";

/**
 * Asks what happens to the coders who are in when a setting changes
 * (docs/plans/joining-and-distribution.md §4): keep, move or block them, as
 * the change offers, or cancel (nothing is saved). Under Block, what
 * blocked coders see. The answer is stored with the draft and applied by
 * the next deploy.
 */
export function ExistingCodersDialog({
  change,
  about,
  busy,
  error,
  onChoose,
  onCancel,
}: {
  change: CoderChange;
  about: ChangedSetting;
  busy: boolean;
  error: string | null;
  /** With `block`: the message blocked coders see. */
  onChoose: (choice: ExistingCoders, blockMessage?: string) => void;
  onCancel: () => void;
}) {
  const offered = CHOICES.filter((c) => change.choices.includes(c.choice));
  const preferred = defaultChoice(change, about);
  const first = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState(change.blockMessage ?? DEFAULT_BLOCK_MESSAGE);
  const blocks = change.choices.includes("block");
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent
        className="max-w-md"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          first.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{changeTitle(about)}</DialogTitle>
          <DialogDescription>The next deploy applies your answer.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-sm">
          {changeLines(change, about).map((line) => (
            <p key={line}>{line}</p>
          ))}
          <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            {offered.map((c) => (
              <li key={c.choice}>
                <span className="font-semibold">{c.label}</span>: {c.text}.
              </li>
            ))}
          </ul>
          {blocks && <BlockMessageField value={message} onChange={setMessage} />}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {offered.map((c) => (
            <Button
              key={c.choice}
              ref={c.choice === preferred ? first : undefined}
              type="button"
              variant={c.choice === preferred ? "default" : "outline"}
              disabled={busy}
              onClick={() => onChoose(c.choice, c.choice === "block" ? changedMessage(message) : undefined)}
            >
              {c.label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
