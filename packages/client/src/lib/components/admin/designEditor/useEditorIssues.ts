import { useMemo } from "react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useUnitFieldsQuery } from "../../../admin/queries";
import { unknownUnitFields } from "../../../design/unitFieldRefs";
import { findItem, flattenTree, itemAtPath, keyOf } from "../../../codebook/tree";
import { itemTitle } from "../../../codebook/conditions";
import type { ChangedItem, EditorIssue } from "./EditorToolbar";
import type { DesignDraft } from "./useDesignDraft";

/**
 * What the editor's toolbar lists about the draft: its errors, its warnings
 * (unit fields the units don't have: `warnings` as the item panel shows
 * them, `warningIssues` for the toolbar), and the items changed since saving.
 */
export function useEditorIssues(client: ResearcherApi, draft: DesignDraft) {
  const unitFieldsQuery = useUnitFieldsQuery(client);
  // Warnings, not errors: units may still be uploaded after the design is written
  // (Fields the design doesn't declare are errors already, at the same items)
  const warnings = useMemo(
    () =>
      unknownUnitFields(draft.cleanItems, unitFieldsQuery.data ?? []).filter(
        (w) => !draft.undeclared.includes(w.field),
      ),
    [draft.cleanItems, unitFieldsQuery.data, draft.undeclared],
  );

  const errors = useMemo<EditorIssue[]>(
    () =>
      draft.validationErrors.map((issue) => ({
        message: issue.message,
        item: ((at) => (at ? itemTitle(at) : null))(itemAtPath(draft.items, issue.path)),
        target: { path: issue.path },
      })),
    [draft.validationErrors, draft.items],
  );
  const warningIssues = useMemo<EditorIssue[]>(
    () => warnings.map((w) => ({ message: w.message, item: w.item, target: { name: w.item } })),
    [warnings],
  );

  const changedItems = useMemo<ChangedItem[]>(
    () =>
      flattenTree(draft.items).flatMap((item) => {
        const key = keyOf(item);
        return key && draft.changed.has(key)
          ? [{ key, name: itemTitle(item), isNew: !findItem(draft.savedItems, key) }]
          : [];
      }),
    [draft.items, draft.changed, draft.savedItems],
  );

  return { warnings, errors, warningIssues, changedItems };
}
