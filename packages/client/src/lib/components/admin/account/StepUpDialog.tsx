import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ResearcherApi, StepUpNeed } from "../../../api/httpResearcherApi";
import { stepUpLogIn } from "./login";

const TEXTS: Record<StepUpNeed, string> = {
  recent: "To be sure it is really you, sign in again, then try once more.",
  secondFactor: "This study asks for a login with a second factor: sign in again with one, then try once more.",
};

/**
 * A sensitive action needs the researcher to confirm it's them (step-up,
 * docs/security.md): they sign in again (as the study asks, with a second
 * factor), back to this page, then try once more.
 */
export function StepUpDialog({
  client,
  need,
  onCancel,
}: {
  client: ResearcherApi;
  need: StepUpNeed;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      title="Confirm it's you"
      text={TEXTS[need]}
      confirmLabel="Sign in again"
      onConfirm={() => stepUpLogIn(client)}
      onCancel={onCancel}
    />
  );
}
