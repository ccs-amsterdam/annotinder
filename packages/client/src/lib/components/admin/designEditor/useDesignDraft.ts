import { useMemo, useRef, useState } from "react";
import {
  type DesignItem,
  type InLoopItem,
  type StudyEnd,
  type DesignVersion,
  type DesignVersionMeta,
  type TopLevelItem,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCreateDesignVersionMutation, useUpdateDesignVersionMutation } from "../../../admin/queries";
import {
  deleteItems,
  ensureKeys,
  generateKey,
  getUniqueItemName,
  insertAt as insertAtPosition,
  moveAllTo,
  stripKeys,
  updateItem,
  type TreePosition,
} from "../../../design/itemEdit";
import { childrenOf, ELSE, findItem } from "../../../codebook/tree";
import { carryKeys } from "../../../design/itemShape";
import { changedKeys, revertItem } from "../../../design/editHistory";
import type { DesignBackup } from "../../../design/localBackup";
import { useDraftValidation } from "./useDraftValidation";
import { useDraftBackup, useWarnBeforeUnload } from "./useDraftBackup";
import {
  conflictOf,
  isDirty,
  openDraft,
  saveRequest,
  startDraft,
  withConflict,
  withEdit,
  withNewer,
  withoutNewer,
  withRedo,
  withSaved,
  withUndo,
} from "../../../design/draft";

import { defaultItemForType } from "../../../design/newItem";
import { deletedLoopWarning, newLoopId, rememberLoopIds } from "../../../design/loops";
import { withOptional } from "../../../design/itemSettings";
import { getItemKey, type ItemType } from "../designTree/utils";
import { useConfirm } from "../../../hooks/useConfirm";
import type { StudyWho } from "../session/studyWho";

interface UseDesignDraftOptions {
  client: ResearcherApi;
  /** Who the study's coders are: the design is checked for it (a crowd's participant id). */
  who: StudyWho | null;
  /** The version being edited; null/undefined for a new design version. */
  version?: DesignVersion | null;
  readOnly: boolean;
  onSaved: (version: DesignVersion) => void;
  /** Unsaved edits from an earlier session (localBackup.ts), to continue with on this version. */
  restore?: DesignBackup | null;
  /** A draft someone else made while this version was edited: saving asks before it replaces that one. */
  newerDraft?: DesignVersionMeta | null;
  /** The deployed design's items, if any: its loops' ids aren't given to new loops, also once deleted here. */
  deployedItems?: readonly TopLevelItem[] | null;
  /** Unit loops (by id) coders finished units in, with how many: deleting one asks first. */
  loopProgress?: ReadonlyMap<string, number>;
}

/**
 * The editor's in-memory copy of a design version: its items (with
 * client-side `_key`s), the selected item, validation, unsaved-change
 * tracking (per item, with revert), undo/redo, and saving (with a check
 * that nobody else saved meanwhile).
 *
 * State is initialised from `version` once: mount the editor with a `key`
 * per version (DesignManager does) to start over for another version.
 */
export function useDesignDraft({
  client,
  who,
  version,
  readOnly,
  onSaved,
  restore,
  newerDraft,
  deployedItems,
  loopProgress,
}: UseDesignDraftOptions) {
  const confirm = useConfirm();
  // The items, the items as last saved, the revision the edits are based on, undo steps (design/draft.ts)
  const [draft, setDraft] = useState(() => openDraft(startDraft(version, restore)));
  const { items, saved, revision, history, conflict, newer } = draft;
  const [selected, setSelected] = useState<string | null>(null);
  // Saved elsewhere since (a live update): shown, unless there are unsaved edits (draft.ts `withNewer`)
  const [shownVersion, setShownVersion] = useState(version);
  if (version !== shownVersion) {
    setShownVersion(version);
    if (version) setDraft((d) => withNewer(d, version));
  }
  // Unsaved edits that kept a newer version out are gone (undone, reverted): it is taken now
  if (newer?.kept && version && !isDirty(draft) && withNewer(draft, version) !== draft)
    setDraft((d) => withNewer(d, version));

  const createDesignVersion = useCreateDesignVersionMutation(client);
  const updateDesignVersion = useUpdateDesignVersionMutation(client);

  const cleanItems = useMemo(() => stripKeys(items), [items]);
  const { undeclared, validationIssues, validationErrors } = useDraftValidation(
    client,
    version,
    who?.participantParam ?? null,
    cleanItems,
  );
  const dirty = useMemo(() => isDirty({ items, saved }), [items, saved]);
  const valid = items.length > 0 && validationErrors.length === 0;
  const canSave = !readOnly && dirty;
  const changed = useMemo(() => changedKeys(items, saved), [items, saved]);
  const selectedItem = selected ? findItem(items, selected) : null;

  useWarnBeforeUnload(dirty);

  const backup = useDraftBackup({
    studyId: client.studyId ?? 0,
    designVersionId: version?.id ?? null,
    restoring: Boolean(restore),
    active: !readOnly,
    dirty,
    revision,
    items,
    saved,
  });

  /** Every edit goes through here: it becomes an undo step (see editHistory.ts). */
  function setItems(next: TopLevelItem[]) {
    if (readOnly) return;
    setDraft((d) => withEdit(d, next, Date.now()));
  }

  /** One item back as it was last saved (removed, if it is new). */
  function revert(key: string) {
    setItems(revertItem(items, saved, key));
  }

  /** Every unsaved change undone (itself an undo step). */
  function revertAll() {
    setItems(saved);
  }

  // Loop ids this editor has seen (also of loops deleted since): a new loop never gets one of them
  const seenLoopIds = useRef(new Set<string>());

  function createItem(type: ItemType) {
    const name = getUniqueItemName(items, type);
    // A new loop's id: the next one not used in this design as far as the editor knows it
    const loopId =
      type === "unit_loop" ? newLoopId(seenLoopIds.current, [items, saved, deployedItems ?? []]) : undefined;
    return { ...defaultItemForType(type, name, loopId), _key: generateKey() };
  }

  // A loop just added: its layout item, which the editor asks to set up first (NewLoopDialog)
  const [newLoopLayout, setNewLoopLayout] = useState<string | null>(null);

  function insertAt(position: TreePosition, type: ItemType) {
    const item = ensureKeys([createItem(type)] as InLoopItem[])[0] as DesignItem;
    setItems(ensureKeys(insertAtPosition(items, position, item)));
    const layout = item.type === "unit_loop" ? item.children?.find((c) => c.type === "layout") : undefined;
    const layoutKey = layout ? getItemKey(layout) : null;
    setSelected(layoutKey ?? getItemKey(item));
    setNewLoopLayout(layoutKey);
  }

  /** A branch's else items begin: its else part (codebook/tree.ts `ELSE`) with a first item of `type`, selected. */
  function addElse(branchKey: string, type: ItemType) {
    const first = createItem(type);
    const stand = { type: ELSE, _key: generateKey(), children: [first] } as unknown as DesignItem;
    setItems(ensureKeys(insertAtPosition(items, { into: branchKey }, stand)));
    setSelected(first._key);
  }

  /** Items (and what is inside them) deleted, after asking. */
  async function remove(requested: string[]): Promise<void> {
    // The Study entry stays
    const keys = requested.filter((key) => findItem(items, key)?.type !== "session");
    if (keys.length === 0) return;
    const what = keys.length === 1 ? "this item" : `these ${keys.length} items`;
    // "And everything inside" only where something is inside
    const holds = keys.some((key) => (childrenOf(findItem(items, key)) ?? []).length > 0);
    const next = deleteItems(items, keys);
    const warning = deletedLoopWarning(items, next, loopProgress);
    const yes = await confirm({
      title: `Delete ${what}${holds ? " and everything inside" : ""}?`,
      text: warning,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!yes) return;
    rememberLoopIds(seenLoopIds.current, [items]);
    setItems(next);
    if (selected !== null && !findItem(next, selected)) setSelected(null);
  }

  /** Items (topmost selected, in design order) moved to a position. */
  function move(keys: string[], position: TreePosition) {
    // The Study entry stays first
    setItems(
      moveAllTo(
        items,
        keys.filter((key) => findItem(items, key)?.type !== "session"),
        position,
      ),
    );
  }

  /** The study's normal end (the Study entry's `end`); undefined: none. */
  function setStudyEnd(end: StudyEnd | undefined) {
    setItems(items.map((i) => (i.type === "session" ? withOptional(i, "end", end) : i)));
  }

  function update(key: string, next: DesignItem) {
    // Keep the client-side key, so the item stays selected
    setItems(updateItem(items, key, Object.assign({}, next, { _key: key })));
  }

  /** All items replaced (the JSON view): items keep their keys by name, so they stay the same items. */
  function replaceAll(next: TopLevelItem[]) {
    setItems(ensureKeys(carryKeys(next, items)));
  }

  /**
   * Saves the draft (even with validation errors). A save based on an older
   * revision than the server has is refused (someone else saved), and so is
   * one that would pass by a draft someone else made meanwhile: then
   * `conflict` is set, and `save({ overwrite: true })` saves anyway.
   */
  async function save({ overwrite = false }: { overwrite?: boolean } = {}): Promise<DesignVersion> {
    if (readOnly) throw new Error("This version is read only");
    const sent = items;
    const request = saveRequest({ items: cleanItems, version, revision, newerDraft, overwrite });
    if ("conflict" in request) {
      setDraft((d) => withConflict(d, request.conflict));
      throw new Error("Someone else saved a draft meanwhile");
    }
    try {
      const result =
        "create" in request
          ? await createDesignVersion.mutateAsync(request.create)
          : await updateDesignVersion.mutateAsync({ id: request.update, body: request.body });
      setDraft((d) => withSaved(d, sent, result));
      backup.clear();
      onSaved(result);
      return result;
    } catch (err) {
      const refused = conflictOf(err);
      if (!refused) throw err;
      setDraft((d) => withConflict(d, refused));
      throw new Error("Someone else saved this draft meanwhile", { cause: err });
    }
  }

  return {
    items,
    cleanItems,
    selected,
    selectedItem,
    validationIssues,
    validationErrors,
    /** Unit fields the design uses but doesn't declare (errors, at the items that use them). */
    undeclared,
    dirty,
    valid,
    canSave,
    /** The items as last saved. */
    savedItems: saved,
    /** Keys of items that are new or changed since the last save. */
    changed,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    conflict,
    dismissConflict: () => setDraft((d) => withConflict(d, null)),
    /** A newer saved version arrived meanwhile (a live update): taken over, or kept out by unsaved edits. */
    newer,
    dismissNewer: () => setDraft(withoutNewer),
    saving: createDesignVersion.isPending || updateDesignVersion.isPending,
    saveError: conflict ? null : (createDesignVersion.error ?? updateDesignVersion.error),
    select: setSelected,
    insertAt,
    newLoopLayout,
    closeNewLoop: () => setNewLoopLayout(null),
    addElse,
    remove,
    move,
    update,
    setStudyEnd,
    replaceAll,
    undo: () => setDraft(withUndo),
    redo: () => setDraft(withRedo),
    revert,
    revertAll,
    save,
  };
}

export type DesignDraft = ReturnType<typeof useDesignDraft>;
