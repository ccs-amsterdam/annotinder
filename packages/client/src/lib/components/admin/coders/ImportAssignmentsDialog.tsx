import { useState } from "react";
import { listedCoders, type AssignmentRow } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCodersQuery, useImportAssignmentsMutation } from "../../../admin/queries";
import { assignmentRows } from "../../../admin/importAssignments";
import { unknownCodersOf } from "../../../admin/setsFromColumn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilePicker } from "../units/upload/FilePicker";
import { AddUnknownCoders } from "../units/AddUnknownCoders";

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

const unknownText = (unknown: readonly string[]) =>
  `No coder of this study signs in with ${unknown.length === 1 ? "this address" : "these addresses"}: ${listedCoders(unknown)}. Add ${unknown.length === 1 ? "this coder" : "these coders"}, then import again.`;

/**
 * "Import assignments" (docs/plans/units-as-data.md §4): a CSV file with
 * `id`, `email` and optionally `order` replaces the draft's coder set.
 * Addresses without a coder can be added as coders here, as when making
 * the coder set from a column.
 */
export function ImportAssignmentsDialog({ client, onClose }: { client: ResearcherApi; onClose: () => void }) {
  const coders = useCodersQuery(client).data?.coders ?? [];
  const importRows = useImportAssignmentsMutation(client);
  const [read, setRead] = useState<{ name: string; rows: AssignmentRow[] } | { name: string; error: string } | null>(
    null,
  );
  const unknown = unknownCodersOf(importRows.error);
  const open = async (file: File) => {
    importRows.reset();
    setRead({ name: file.name, ...assignmentRows(await file.text()) });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import assignments</DialogTitle>
          <DialogDescription>
            A CSV file with the columns <span className="font-mono">id</span> (the unit),{" "}
            <span className="font-mono">email</span> (its coder) and optionally <span className="font-mono">order</span>{" "}
            (its place in the coder&apos;s units). It replaces the coder set in the draft.
          </DialogDescription>
        </DialogHeader>
        <FilePicker onFile={(file) => void open(file)} />
        {read && "error" in read && <p className="text-sm text-destructive">{read.error}</p>}
        {read && "rows" in read && (
          <p className="text-sm text-muted-foreground">
            {read.name}: {count(read.rows.length, "row")} for{" "}
            {count(new Set(read.rows.map((r) => r.email.toLowerCase())).size, "coder")}.
          </p>
        )}
        {unknown.length > 0 ? (
          <AddUnknownCoders client={client} unknown={unknown} existing={coders} message={unknownText(unknown)} />
        ) : (
          importRows.isError && <p className="text-sm text-destructive">{importRows.error.message}</p>
        )}
        <div className="flex gap-2">
          <Button
            disabled={!read || !("rows" in read) || importRows.isPending}
            onClick={() => read && "rows" in read && importRows.mutate({ rows: read.rows }, { onSuccess: onClose })}
          >
            {importRows.isPending ? "Importing..." : "Import"}
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
