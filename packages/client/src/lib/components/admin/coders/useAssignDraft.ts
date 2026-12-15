import { useCallback, useEffect, useMemo, useState } from "react";
import { distributionDivide, ownCodersPerUnit, signsIn } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useAssignCoderUnitsMutation,
  useCoderUnitsQuery,
  useCodersQuery,
  useDistributionQuery,
  useSetGroupsQuery,
  useUnitsQuery,
} from "../../../admin/queries";
import { assignmentWith, changeList, type AssignChanges, type AssignData } from "../../../admin/teamUnits";

/** Where a page tells the study's pages it has unsaved changes, and how to save them (the leave-page guard). */
export interface UnsavedReport {
  onDirtyChange: (dirty: boolean) => void;
  registerSave: (save: (() => Promise<unknown>) | null) => void;
}

/** The page's changes per coder ("I assign them"), a draft until Save: kept by the Coders page, so they outlast its tabs. */
export interface AssignDraft {
  changes: AssignChanges;
  setChanges: (changes: AssignChanges) => void;
  dirty: boolean;
  /** Saves the changes (throws when they don't fit any more: the error shows). */
  save: () => Promise<void>;
  revert: () => void;
  saving: boolean;
  error: Error | null;
}

/** The changes, and saving them; reported to the leave-page guard (`report`) while there are any. */
export function useAssignChanges(client: ResearcherApi, report?: UnsavedReport): AssignDraft {
  const [changes, setChanges] = useState<AssignChanges>(() => new Map());
  const assign = useAssignCoderUnitsMutation(client);
  const { mutateAsync } = assign;
  const dirty = changes.size > 0;
  const save = useCallback(async () => {
    if (changes.size === 0) return;
    await mutateAsync({ changes: changeList(changes) });
    setChanges(new Map());
  }, [mutateAsync, changes]);
  const { onDirtyChange, registerSave } = report ?? {};
  useEffect(() => onDirtyChange?.(dirty), [onDirtyChange, dirty]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => {
    registerSave?.(save);
    return () => registerSave?.(null);
  }, [registerSave, save]);
  const { reset, isPending: saving, error } = assign;
  return useMemo(
    () => ({
      changes,
      setChanges,
      dirty,
      save,
      revert: () => {
        reset();
        setChanges(new Map());
      },
      saving,
      error,
    }),
    [changes, dirty, save, reset, saving, error],
  );
}

/** What the assigning works on (`AssignData`), once it is all read; null before. */
export function useAssignData(client: ResearcherApi): AssignData | null {
  const units = useUnitsQuery(client).data;
  const groups = useSetGroupsQuery(client).data;
  const coders = useCodersQuery(client).data?.coders;
  const seen = useCoderUnitsQuery(client).data;
  const draft = useDistributionQuery(client).data?.draft;
  return useMemo(() => {
    if (!units || !groups || !coders || !seen || !draft) return null;
    return {
      unitIds: units.map((u) => u.id),
      groups,
      coders: coders.filter((c) => signsIn(c.joinedBy)).map((c) => c.coder),
      coded: new Map(seen.coders.map((c) => [c.coder, c.coded])),
      perUnit: ownCodersPerUnit(draft),
    };
  }, [units, groups, coders, seen, draft]);
}

/** The assignment with the page's changes (null while loading). */
export function usePreview(data: AssignData | null, changes: AssignChanges) {
  return useMemo(() => data && assignmentWith(data, changes), [data, changes]);
}

/** The draft's most units per coder where units are divided automatically (undefined: no limit). */
export function useDefaultMax(client: ResearcherApi): number | undefined {
  const draft = useDistributionQuery(client).data?.draft;
  return draft && distributionDivide(draft)?.unitsPerCoder?.max;
}
