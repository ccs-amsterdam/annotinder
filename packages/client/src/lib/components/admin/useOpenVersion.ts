import { useEffect, useState } from "react";
import type { DesignVersionMeta } from "@annotinder/contracts";
import type { DesignVersions } from "../../design/versions";
import type { DesignBackup } from "../../design/localBackup";

/** Where the Design page's first version comes from. */
export interface FirstVersion {
  /** Version to open first (e.g. from the overview); null opens the current version. */
  initialVersionId: number | null;
  /** Unsaved edits from an earlier session to continue with: they go on the current version. */
  restore: DesignBackup | null;
  /** The version to open by its number (the URL's `?version=`), if not `initialVersionId`. */
  initialVersion?: number;
}

/**
 * The version to open first: a number is its id, null follows the current
 * version (the draft, else the latest), undefined is the URL's version
 * number (`initialVersion`), known once the versions are. Unsaved edits to
 * continue with go on the current version.
 */
function firstChosen({ restore, initialVersionId, initialVersion }: FirstVersion): number | null | undefined {
  if (restore) return null;
  if (initialVersionId != null) return initialVersionId;
  return initialVersion !== undefined ? undefined : null;
}

/**
 * Which version the Design page has open. `choose`: a version by id (null:
 * the current one). `fromUrl`: waiting for the versions to find the URL's.
 * `selectedId`: the chosen version, null for the current one. `openId`: the
 * version in the editor; `pin(true)` keeps it open while there are unsaved
 * edits, whatever becomes the current version meanwhile (a draft made by a
 * colleague, or by an upload in another tab). `onVersionChange` gets the
 * open version's number (undefined: the current one) for the URL.
 */
export function useOpenVersion(
  designVersions: DesignVersionMeta[] | undefined,
  versions: DesignVersions,
  first: FirstVersion,
  onVersionChange?: (version: number | undefined) => void,
) {
  const [chosenId, setChosenId] = useState(() => firstChosen(first));
  // The URL's version by its number: undefined until the versions are known, null if there is none (or it is the current one)
  const urlId = designVersions ? (designVersions[(first.initialVersion ?? 0) - 1]?.id ?? null) : undefined;
  const fromUrl = chosenId === undefined && urlId === undefined;
  const selectedId = chosenId !== undefined ? chosenId : urlId === versions.currentId ? null : (urlId ?? null);
  // The open version, in the URL (the current one: none)
  const shownNumber = selectedId === null ? undefined : (versions.numberOf(selectedId) ?? undefined);
  useEffect(() => {
    if (!fromUrl) onVersionChange?.(shownNumber);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the open version changes
  }, [shownNumber, fromUrl]);
  const [pinned, setPinned] = useState<{ id: number | null } | null>(null);
  const followedId = fromUrl ? null : (selectedId ?? versions.currentId);
  const openId = pinned ? pinned.id : followedId;
  const pin = (on: boolean) => setPinned((p) => (on ? (p ?? { id: openId }) : null));
  return { openId, selectedId, fromUrl, pinned: pinned !== null, choose: setChosenId, pin };
}
