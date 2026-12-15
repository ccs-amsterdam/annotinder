import { useRef, useState } from "react";
import { clearBackup } from "../../../design/localBackup";
import type { TabId } from "../../../admin/tabs";
import type { LeaveGuard } from "../AdminApp";

/** Asks before doing something that replaces the editor's unsaved edits; without any, does it at once. */
export type AskFirst = (action: () => void) => void;

/** The pages whose unsaved changes are asked about: the editor, and the Coders page's changes to who has which units. */
const GUARDED: readonly TabId[] = ["Design", "Coders"];

/**
 * Unsaved edits in the editor or on the Coders page are asked about (save,
 * discard or stay) before they are lost: on leaving the page (another page,
 * another study, the browser's back button), and before something opens
 * the editor anew (`askFirst`: continuing with edits from an earlier
 * session, opening another version). The page reports whether it has
 * unsaved edits (`setDirty`) and how to save them (`registerSave`);
 * `dialog` are the props of the `UnsavedChangesDialog`.
 */
export function useSaveBeforeLeaving(useLeaveGuard: LeaveGuard, studyId: number, tab: TabId) {
  const [dirty, setDirty] = useState(false);
  const unsaved = dirty && GUARDED.includes(tab);
  const leave = useLeaveGuard(unsaved);
  const save = useRef<(() => Promise<unknown>) | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What waits for an answer, other than leaving
  const [waiting, setWaiting] = useState<(() => void) | null>(null);

  /** What was asked about goes ahead: the waiting action, or leaving. */
  const proceed = () => {
    setDirty(false);
    setError(null);
    setWaiting(null);
    // After this render: an action that navigates must find the edits gone, or the leave guard asks again
    if (waiting) setTimeout(waiting);
    else leave.proceed();
  };

  async function saveAndProceed() {
    setSaving(true);
    setError(null);
    try {
      await save.current?.();
      proceed();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const askFirst: AskFirst = (action) => {
    if (unsaved) setWaiting(() => action);
    else action();
  };

  return {
    setDirty,
    registerSave: (fn: (() => Promise<unknown>) | null) => {
      save.current = fn;
    },
    askFirst,
    dialog: {
      open: leave.blocked || waiting !== null,
      isSaving: saving,
      error,
      onCancel: () => {
        if (waiting) setWaiting(null);
        else leave.stay();
        setError(null);
      },
      onDiscard: () => {
        // The editor's unsaved edits are also kept in the browser (design/localBackup.ts)
        if (tab === "Design") clearBackup(studyId);
        proceed();
      },
      onSave: saveAndProceed,
    },
  };
}
