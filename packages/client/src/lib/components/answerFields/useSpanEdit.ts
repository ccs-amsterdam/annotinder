import { useCallback } from "react";
import { optionLabel, type SpanAnswer } from "@annotinder/contracts";
import { PRIORITY } from "../../keyboard/controller";
import { useKeyScope, useKeyTargets } from "../../keyboard/hooks";
import type { SpanAnnotationState } from "../../context/spanAnnotation";

/** What the span editor's actions do after their change; without one, they close the editor. */
export interface SpanEditCallbacks {
  onCancel?: () => void;
  onCodeChanged?: (newCode: string) => void;
  onDelete?: () => void;
}

/**
 * The span editor's actions: cancel, change the span's label, delete it.
 * Each then calls its callback, or closes the editor (clears the pending
 * selection and focus).
 */
export function useSpanEditActions(
  annotation: SpanAnnotationState,
  span: SpanAnswer,
  { onCancel, onCodeChanged, onDelete }: SpanEditCallbacks,
) {
  const close = useCallback(() => {
    annotation.setPendingSpan(null);
    annotation.setFocusedSpanId(null);
  }, [annotation]);

  const cancel = useCallback(() => (onCancel ?? close)(), [onCancel, close]);

  const changeCode = useCallback(
    (newCode: string) => {
      if (newCode === span.value) return;
      annotation.updateSpan(span.id, newCode);
      if (onCodeChanged) onCodeChanged(newCode);
      else close();
    },
    [annotation, span, onCodeChanged, close],
  );

  const remove = useCallback(() => {
    annotation.removeSpan(span.id);
    (onDelete ?? close)();
  }, [annotation, span, onDelete, close]);

  return { cancel, changeCode, remove };
}

/**
 * The span editor's keys: the shortcut style's keys change its label,
 * Delete/Backspace removes it, Escape cancels. Returns each label's key.
 */
export function useSpanEditKeys(
  annotation: SpanAnnotationState,
  { cancel, changeCode, remove }: ReturnType<typeof useSpanEditActions>,
): (string | null)[] {
  const labelKeys =
    useKeyTargets(
      [annotation.options.map((o) => ({ label: optionLabel(o) }))],
      (_, index) => changeCode(annotation.options[index].value),
      { priority: PRIORITY.menu },
    ).keys[0] ?? [];
  useKeyScope(
    (press) => {
      if (press.key === "Escape") {
        cancel();
        return true;
      }
      if (press.key === "Delete" || press.key === "Backspace") {
        remove();
        return true;
      }
      return false;
    },
    true,
    { priority: PRIORITY.menu },
  );
  return labelKeys;
}
