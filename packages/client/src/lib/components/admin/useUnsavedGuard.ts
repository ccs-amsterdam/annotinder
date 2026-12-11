import { useState } from "react";

/**
 * Asking before leaving unsaved edits: `request(action)` runs the action at
 * once, or, with unsaved edits, once they are saved (`save`) or discarded
 * (`discard`) in the dialog. `dialog`: the UnsavedChangesDialog's props.
 */
export function useUnsavedGuard(isDirty: boolean, save: () => Promise<unknown> | undefined, discard: () => void) {
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function request(action: () => void) {
    if (isDirty) setPendingAction(() => action);
    else action();
  }

  /** Runs the action that waited, and forgets it. */
  function runPending() {
    const action = pendingAction;
    setPendingAction(null);
    action?.();
  }

  async function saveAndContinue() {
    setSaving(true);
    setError(null);
    try {
      await save();
      runPending();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const dialog = {
    open: pendingAction !== null,
    isSaving: saving,
    error,
    onCancel: () => {
      setPendingAction(null);
      setError(null);
    },
    onDiscard: () => {
      discard();
      setError(null);
      runPending();
    },
    onSave: saveAndContinue,
  };
  return { request, dialog };
}
