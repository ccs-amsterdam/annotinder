import { Pencil, Trash2, UserRoundPlus } from "lucide-react";
import { coderLabel, type CoderResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";

/**
 * A coder's row actions: changing their name, email address (expert
 * coders) or pseudonym, giving their units to other coders (expert
 * coders, `HandOverDialog`), and deleting them.
 */
export function CoderActions({
  coder,
  units,
  onEdit,
  onHandOver,
  onDelete,
}: {
  coder: CoderResponse;
  /** Their units in the draft's coder set. */
  units: number;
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
          aria-label={`Give units of ${label} to other coders`}
          title="Move or copy their units to other coders (in the draft)"
          disabled={units === 0}
          onClick={onHandOver}
        >
          <UserRoundPlus className="h-3.5 w-3.5" />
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
