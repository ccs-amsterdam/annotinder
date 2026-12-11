import { Ban, CircleCheck, Layers, Pencil, Trash2, UserRoundPlus } from "lucide-react";
import { coderLabel, signsIn, type CoderResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";

/**
 * A coder's row actions: changing their name, email address (coders who
 * sign in) or pseudonym, giving the units of their set to other coders
 * (`HandOverDialog`), changing how they get units (`CoderUnitsDialog`),
 * blocking or unblocking them, and deleting them.
 */
export function CoderActions({
  coder,
  units,
  busy,
  onEdit,
  onHandOver,
  onUnits,
  onBlock,
  onDelete,
}: {
  coder: CoderResponse;
  /** Their units in the draft's coder set. */
  units: number;
  /** A change of this coder is being saved. */
  busy: boolean;
  onEdit: () => void;
  onHandOver: () => void;
  onUnits: () => void;
  /** Blocks the coder, or unblocks a blocked one. */
  onBlock: (blocked: boolean) => void;
  onDelete: () => void;
}) {
  const signedIn = signsIn(coder.joinedBy);
  const blocked = coder.blockedAt !== null;
  const label = coderLabel(coder);
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Edit ${label}`}
        title={signedIn ? "Change their name, email address or pseudonym" : "Change their pseudonym"}
        onClick={onEdit}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      {signedIn && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Give units of ${label} to other coders`}
          title="Move or copy the units of their set to other coders (in the draft)"
          disabled={units === 0}
          onClick={onHandOver}
        >
          <UserRoundPlus className="h-3.5 w-3.5" />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Change how ${label} gets units`}
        title="Change how they get units"
        onClick={onUnits}
      >
        <Layers className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`${blocked ? "Unblock" : "Block"} ${label}`}
        title={blocked ? "Unblock: they can continue again" : "Block: they can't continue; their answers stay"}
        disabled={busy}
        onClick={() => onBlock(!blocked)}
      >
        {blocked ? <CircleCheck className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${label}`}
        title="Delete this coder and their data"
        onClick={onDelete}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}
