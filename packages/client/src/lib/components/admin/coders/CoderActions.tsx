import { Pencil, Trash2 } from "lucide-react";
import { coderLabel, type CoderResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";

/** A coder's row actions: changing their name, email address (expert coders) or pseudonym, and deleting them. */
export function CoderActions({
  coder,
  onEdit,
  onDelete,
}: {
  coder: CoderResponse;
  onEdit: () => void;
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
