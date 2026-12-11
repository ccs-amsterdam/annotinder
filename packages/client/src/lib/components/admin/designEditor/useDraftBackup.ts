import { useEffect, useState } from "react";
import type { TopLevelItem } from "@annotinder/contracts";
import { backupKeeper } from "../../../design/localBackup";

/** Unsaved edits are copied to the browser's storage this long after the last change. */
const BACKUP_DELAY_MS = 1000;

/**
 * A copy of unsaved edits in the browser, in case it closes (localBackup.ts),
 * written shortly after each change. Without edits this editor's own backup
 * goes; one of an earlier session that is still on offer (`restoring`)
 * stays. Returns the keeper (saving clears it).
 */
export function useDraftBackup({
  studyId,
  designVersionId,
  restoring,
  active,
  dirty,
  revision,
  items,
  saved,
}: {
  studyId: number;
  designVersionId: number | null;
  restoring: boolean;
  /** False for a read-only version: nothing is kept. */
  active: boolean;
  dirty: boolean;
  revision: number | undefined;
  items: TopLevelItem[];
  saved: TopLevelItem[];
}) {
  const [backup] = useState(() => backupKeeper(studyId, restoring));
  useEffect(() => {
    if (!active) return;
    if (!dirty) {
      backup.clear();
      return;
    }
    const timer = setTimeout(
      () => backup.write({ studyId, designVersionId, revision, items, saved, at: Date.now() }),
      BACKUP_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [active, dirty, backup, studyId, designVersionId, revision, items, saved]);
  return backup;
}

/** Asks the browser to confirm closing or reloading the tab while there are unsaved changes. */
export function useWarnBeforeUnload(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [active]);
}
