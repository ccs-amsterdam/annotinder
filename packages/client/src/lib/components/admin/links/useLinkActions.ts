import type { LinkResponse } from "@annotinder/contracts";
import { Ban, KeyRound, RotateCcw } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useRenewLinkSecretMutation, useReopenLinkMutation, useRevokeLinkMutation } from "../../../admin/queries";
import { useConfirm } from "../../../hooks/useConfirm";
import { listActions, type ListAction } from "../../lists/listAction";

/**
 * The study link's actions, each asking first where it stops the link:
 * a new link (a new secret: the old one stops working), revoking it, and
 * reopening a revoked one. Coders who started keep working. Without a
 * link: none.
 */
export function useLinkActions(
  client: ResearcherApi,
  link: LinkResponse | undefined,
): { actions: ListAction[]; error: Error | null } {
  const revoke = useRevokeLinkMutation(client);
  const reopen = useReopenLinkMutation(client);
  const renew = useRenewLinkSecretMutation(client);
  const confirm = useConfirm();
  const ask = async (title: string, text: string, confirmLabel: string, then: () => void) => {
    if (await confirm({ title, text, confirmLabel, destructive: true })) then();
  };
  const actions = !link
    ? []
    : listActions([
        {
          label: "New link…",
          icon: KeyRound,
          disabled: renew.isPending,
          onSelect: () =>
            void ask(
              "Make a new link?",
              "The current link stops working; coders who started keep working.",
              "Make a new link",
              () => renew.mutate(link.id),
            ),
        },
        !link.revokedAt && {
          label: "Revoke…",
          icon: Ban,
          destructive: true,
          disabled: revoke.isPending,
          onSelect: () =>
            void ask("Revoke the link?", "New coders can't join with it; started coders keep working.", "Revoke", () =>
              revoke.mutate(link.id),
            ),
        },
        !!link.revokedAt && {
          label: "Reopen",
          icon: RotateCcw,
          disabled: reopen.isPending,
          onSelect: () => reopen.mutate(link.id),
        },
      ]);
  return { actions, error: revoke.error ?? reopen.error ?? renew.error };
}
