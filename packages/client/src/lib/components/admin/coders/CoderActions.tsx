import { Pencil, Trash2, UserMinus } from "lucide-react";
import { coderLabel, type CoderResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";

/**
 * A coder's row actions: changing their name, email address (expert
 * coders) or pseudonym, handing the units they haven't coded to the
 * other coders, and deleting them.
 */
export function CoderActions({
  coder,
  movable,
  onEdit,
  onHandOver,
  onDelete,
}: {
  coder: CoderResponse;
  /** How many units of the draft they haven't coded and other coders can take. */
  movable: number;
  onEdit: () => void;
  onHandOver: () => void;
  onDelete: () => void;
}) {
  const expert = coder.kind === "expert";
  const label = coderLabel(coder);
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Edit ${label}`}
        title={expert ? "Change their name, email address or pseudonym" : "Change their pseudonym"}
        onClick={onEdit}
      >
        <Pencil className="h-3.5 w-3.5" />
      </Button>
      {expert && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Move ${movable} units of ${label} to the other coders`}
          title={`Move the ${movable} units they haven't coded to the other coders (in the draft)`}
          disabled={movable === 0}
          onClick={onHandOver}
        >
          <UserMinus className="h-3.5 w-3.5" />
        </Button>
      )}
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
