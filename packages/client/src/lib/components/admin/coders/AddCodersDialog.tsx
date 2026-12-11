import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AddCodersForm } from "./AddCodersForm";

/** "Add coders": makes coders from a pasted list of email addresses. */
export function AddCodersDialog({
  client,
  existing,
  onClose,
}: {
  client: ResearcherApi;
  existing: readonly { name?: string | null; email?: string | null }[];
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add coders</DialogTitle>
          <DialogDescription>
            These coders sign in with their email address. You can change it later, and the name too. Each coder gets a
            random id, which your results use, and a pseudonym.
          </DialogDescription>
        </DialogHeader>
        <AddCodersForm client={client} existing={existing} onAdded={onClose} />
      </DialogContent>
    </Dialog>
  );
}
