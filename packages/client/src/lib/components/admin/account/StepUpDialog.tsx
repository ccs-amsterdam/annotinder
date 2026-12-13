import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { stepUpLogIn } from "./login";

/**
 * A sensitive action needs the researcher to confirm it's them (step-up,
 * docs/security.md): they sign in again, back to this page, then try once
 * more.
 */
export function StepUpDialog({ client, onCancel }: { client: ResearcherApi; onCancel: () => void }) {
  return (
    <ConfirmDialog
      title="Confirm it's you"
      text="To be sure it is really you, sign in again, then try once more."
      confirmLabel="Sign in again"
      onConfirm={() => stepUpLogIn(client)}
      onCancel={onCancel}
    />
  );
}
