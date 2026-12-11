import type { ResearcherApi } from "../../api/httpResearcherApi";
import {
  useCreateDesignVersionMutation,
  useDeleteDesignVersionMutation,
  useUpdateDesignVersionMutation,
} from "../../admin/queries";
import type { DesignVersions } from "../../design/versions";
import { useConfirm } from "../../hooks/useConfirm";

/**
 * Restoring a version as the draft, and deleting the draft, with the
 * questions asked first and what went wrong. `request`: runs an action once
 * unsaved edits are saved or discarded; `unsavedDraft`: the draft is open
 * with unsaved edits. `onRestored` gets the version to open (null: the
 * current one, the draft); `onDraftDeleted` follows a deleted draft.
 */
export function useVersionActions({
  client,
  versions,
  request,
  unsavedDraft,
  onRestored,
  onDraftDeleted,
}: {
  client: ResearcherApi;
  versions: DesignVersions;
  request: (action: () => void) => void;
  unsavedDraft: boolean;
  onRestored: (openId: number | null) => void;
  onDraftDeleted: () => void;
}) {
  const createDesignVersion = useCreateDesignVersionMutation(client);
  const updateDesignVersion = useUpdateDesignVersionMutation(client);
  const deleteDesignVersion = useDeleteDesignVersionMutation(client);
  const confirm = useConfirm();
  const liveNumber = versions.liveId === null ? null : versions.numberOf(versions.liveId);
  const draftNumber = versions.draftId === null ? null : versions.numberOf(versions.draftId);

  /** Something that went wrong, shown until acknowledged. */
  function tell(title: string, e: unknown) {
    void confirm({ title, text: e instanceof Error ? e.message : String(e), confirmLabel: "OK", cancelLabel: null });
  }

  /** Copies a version into the draft (replacing the draft's content, if there is one). */
  async function restoreVersion(id: number) {
    // Asked first: cancelling it after unsaved edits were discarded would leave them untracked
    const replace = {
      title: `Replace the draft (v${draftNumber}) with the content of v${versions.numberOf(id)}?`,
      confirmLabel: "Replace",
      destructive: true,
    };
    if (versions.draftId !== null && !(await confirm(replace))) return;
    request(async () => {
      try {
        const source = await client.getDesignVersion(id);
        const body = { items: source.items, session: source.session, public: source.public };
        if (versions.draftId !== null) {
          await updateDesignVersion.mutateAsync({ id: versions.draftId, body });
          onRestored(null);
        } else {
          const created = await createDesignVersion.mutateAsync(body);
          onRestored(created.id);
        }
      } catch (e) {
        tell(`Could not restore v${versions.numberOf(id)}`, e);
      }
    });
  }

  /** Deletes the draft: its saved changes are gone, for everyone. Only from the versions dialog. */
  async function deleteDraft() {
    if (versions.draftId === null) return;
    const text =
      `Everything saved in it since v${liveNumber ?? draftNumber} is deleted, ` +
      `for everyone who edits this design. This can't be undone.` +
      (unsavedDraft ? " Your unsaved changes are lost too." : "");
    if (!(await confirm({ title: `Delete draft v${draftNumber}?`, text, confirmLabel: "Delete", destructive: true })))
      return;
    try {
      await deleteDesignVersion.mutateAsync(versions.draftId);
    } catch (e) {
      tell("Could not delete the draft", e);
      return;
    }
    onDraftDeleted();
  }

  return { restoreVersion, deleteDraft };
}
