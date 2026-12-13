import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Join, DesignVersion, DesignVersionMeta } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { useCoderNames, useStudyQuery } from "../../admin/queries";
import { DeployedValuesContext } from "../../design/deployedValues";
import { DesignJsonEditor } from "./DesignJsonEditor";
import { useDesignDraft, type DesignDraft } from "./designEditor/useDesignDraft";
import { EditorToolbar, type EditorIssue, type EditorView } from "./designEditor/EditorToolbar";
import { findItem, itemAtPath, keyOf } from "../../codebook/tree";
import { itemTitle } from "../../codebook/conditions";
import type { DesignBackup } from "../../design/localBackup";
import type { DesignEditorMode } from "../../design/versions";
import type { UnitFieldWarning } from "../../design/unitFieldRefs";
import { cn } from "cn";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { TreePanel } from "./designEditor/TreePanel";
import { LiveUpdateBanner } from "./designEditor/LiveUpdateBanner";
import { useStudyPresence } from "../../admin/presence";
import { NewLoopDialog } from "./designEditor/NewLoopDialog";
import { OpenUnitsContext } from "./designEditor/openUnits";
import { ItemPanel, PreviewPanel } from "./designEditor/ItemPanel";
import { StudyJoinContext } from "./session/studyJoin";
import { CoderNamesContext } from "./coders/CoderNamesContext";
import { useEditorIssues } from "./designEditor/useEditorIssues";
import { useDeployedDesign } from "./designEditor/useDeployedDesign";
import { exportDesign } from "./designEditor/exportDesign";
import { SaveConflictDialog } from "./designEditor/SaveConflictDialog";

/** The editor's save function, for a parent to save from e.g. an "unsaved changes" dialog. */
export type SaveFn = () => Promise<DesignVersion>;

interface DesignEditorProps {
  client: ResearcherApi;
  /** How coders join the study (the draft setting; null: not chosen yet): the design is checked for it. */
  join: Join | null;
  /** The version's number as people see it (v1, v2, ...): in an exported design file. */
  versionNumber?: number | null;
  /** The version to edit; null/undefined for a new design version. Mount with a `key` per version. */
  version?: DesignVersion | null;
  mode?: DesignEditorMode;
  /** Shown below the toolbar: what version this is and what to do next. */
  banner?: ReactNode;
  onSaved: (version: DesignVersion) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onOpenVersions?: () => void;
  /** Receives the editor's save function (and null on unmount). */
  registerSave?: (save: SaveFn | null) => void;
  /** Loads the saved version again, dropping the editor's state (after a save conflict). */
  onReload?: () => void;
  /** Unsaved edits from an earlier session, to continue with on this version. */
  restore?: DesignBackup | null;
  /** A draft someone else made while this version was edited: saving asks before it replaces that one. */
  newerDraft?: DesignVersionMeta | null;
  /** Called once the editor started from `restore` (it is used once). */
  onRestored?: () => void;
  /** Tree, form and preview side by side, whatever the window's width (the guide's sample). */
  wideLayout?: boolean;
  /** The item selected at the start, by name (`session`: the Study entry, on the values a link carries). */
  initialSelect?: string;
  /** To the Units page (a unit block's "No units yet"). */
  onOpenUnits?: () => void;
}

/** Wide enough for the tree, the form and the preview side by side. */
const WIDE_SCREEN = "(min-width: 1500px)";
/** Phones: one pane at a time, the tree first; an item's form opens full width, with a way back. */
const NARROW_SCREEN = "(max-width: 767px)";

/**
 * Whole-document design editor (docs/client.md §7): holds one in-memory
 * copy of the items (`useDesignDraft`), edited in the browser and saved in
 * one `PUT`/`POST /design` call.
 *
 * Parts (in ./designEditor):
 * - useDesignDraft      items, selection, validation, unsaved changes, saving
 * - EditorToolbar       issues, Visual/JSON toggle, Versions/Save/Deploy
 * - TreePanel           the item tree (left)
 * - ItemPanel           the selected item's form or preview (right)
 * - PreviewPanel        on wide screens, the live preview in a third column
 */
export function DesignEditor({
  client,
  join,
  versionNumber,
  version,
  mode = "draft",
  banner,
  onSaved,
  onDirtyChange,
  onOpenVersions,
  registerSave,
  onReload,
  restore,
  newerDraft,
  onRestored,
  wideLayout = false,
  initialSelect,
  onOpenUnits,
}: DesignEditorProps) {
  const readOnly = mode === "history";
  const { deployedItems, deployedValues, loopProgress } = useDeployedDesign(client, readOnly);
  // Conditions on $session.coder hold ids: the editor shows the coders' names
  const coderNames = useCoderNames(client);
  const draft = useDesignDraft({
    client,
    join,
    version,
    readOnly,
    onSaved,
    restore,
    newerDraft,
    deployedItems,
    loopProgress,
  });
  const [view, setView] = useState<EditorView>("tree");
  const studyName = useStudyQuery(client).data?.name;
  const present = useStudyPresence(client.studyId);
  const onDesignPage = useMemo(() => present.filter((p) => p.page === "Design"), [present]);
  const { warnings, errors, warningIssues, changedItems } = useEditorIssues(client, draft);
  useEditorMount(draft, { initialSelect, restored: Boolean(restore), onRestored, onDirtyChange, registerSave });

  /** Opens the item an issue is about, in the visual editor. */
  function openIssue(issue: EditorIssue) {
    if (selectIssue(draft, issue)) setView("tree");
  }

  return (
    <OpenUnitsContext.Provider value={onOpenUnits}>
      <StudyJoinContext.Provider value={join}>
        <CoderNamesContext.Provider value={coderNames}>
          <DeployedValuesContext.Provider value={deployedValues}>
            <div className="flex h-full min-h-[32rem] flex-col gap-2">
              <EditorToolbar
                status={banner}
                mode={mode}
                view={view}
                onViewChange={setView}
                errors={errors}
                warnings={warningIssues}
                onOpenIssue={openIssue}
                dirty={draft.dirty}
                canSave={draft.canSave}
                canUndo={draft.canUndo}
                canRedo={draft.canRedo}
                onUndo={draft.undo}
                onRedo={draft.redo}
                changedItems={changedItems}
                onRevertItem={draft.revert}
                onRevertAll={draft.revertAll}
                saving={draft.saving}
                onSave={() => void draft.save().catch(() => {})}
                onOpenVersions={onOpenVersions}
                onExport={(kind) =>
                  exportDesign(kind, { client, items: draft.cleanItems, version, versionNumber, studyName })
                }
              />

              <LiveUpdateBanner newer={draft.newer} onDismiss={draft.dismissNewer} alsoHere={onDesignPage} />

              {draft.saveError && <p className="text-sm text-destructive">{draft.saveError.message}</p>}

              <SaveConflictDialog draft={draft} onReload={onReload} />

              {view === "json" ? (
                <div className="min-h-0 flex-1 overflow-hidden">
                  <DesignJsonEditor items={draft.cleanItems} onChange={draft.replaceAll} disabled={readOnly} />
                </div>
              ) : (
                <EditorPanes
                  client={client}
                  draft={draft}
                  readOnly={readOnly}
                  warnings={warnings}
                  wideLayout={wideLayout}
                />
              )}
              {!readOnly && <NewLoopDialog client={client} draft={draft} />}
            </div>
          </DeployedValuesContext.Provider>
        </CoderNamesContext.Provider>
      </StudyJoinContext.Provider>
    </OpenUnitsContext.Provider>
  );
}

/** Selects the item an issue is about; false if it isn't there (any more). */
function selectIssue(draft: DesignDraft, issue: EditorIssue): boolean {
  const target = issue.target;
  const item = !target
    ? null
    : "path" in target
      ? itemAtPath(draft.items, target.path)
      : findItem(draft.items, target.name);
  if (!item) return false;
  draft.select(keyOf(item) ?? itemTitle(item));
  return true;
}

/**
 * What the editor does with its parent: on mount, selects `initialSelect`
 * and reports that the backup was used (`restored`); then reports unsaved
 * changes, and registers its save function.
 */
function useEditorMount(
  draft: DesignDraft,
  {
    initialSelect,
    restored,
    onRestored,
    onDirtyChange,
    registerSave,
  }: Pick<DesignEditorProps, "initialSelect" | "onRestored" | "onDirtyChange" | "registerSave"> & {
    restored: boolean;
  },
) {
  useEffect(() => {
    if (initialSelect === undefined) return;
    const item =
      initialSelect === "session"
        ? (draft.items.find((i) => i.type === "session") ?? null)
        : findItem(draft.items, initialSelect);
    if (item) draft.select(keyOf(item) ?? itemTitle(item));
    // Only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (restored) onRestored?.();
    // Only on mount: the draft took the backup as its initial state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { dirty } = draft;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    registerSave?.(draft.save);
    return () => registerSave?.(null);
  });
}

/**
 * The visual editor's panes: the tree, the selected item's form and, on wide
 * screens, the preview. On phones one at a time: the tree, or the selected
 * item with a way back.
 */
function EditorPanes({
  client,
  draft,
  readOnly,
  warnings,
  wideLayout,
}: {
  client: ResearcherApi;
  draft: DesignDraft;
  readOnly: boolean;
  warnings: UnitFieldWarning[];
  wideLayout: boolean;
}) {
  const wideScreen = useMediaQuery(WIDE_SCREEN);
  const narrowScreen = useMediaQuery(NARROW_SCREEN);
  const wide = wideLayout || wideScreen;
  const narrow = !wideLayout && narrowScreen;
  // On a narrow screen: the selected item, else the tree (Back deselects)
  const showItemOnly = narrow && draft.selectedItem !== null;
  return (
    <div
      className={cn(
        "grid min-h-0 flex-1 gap-3 overflow-hidden",
        narrow ? "grid-cols-1" : wide ? "grid-cols-[1fr_1.15fr_1fr]" : "grid-cols-2",
      )}
    >
      {!showItemOnly && <TreePanel client={client} draft={draft} readOnly={readOnly} />}
      {(!narrow || showItemOnly) && (
        <ItemPanel
          client={client}
          draft={draft}
          readOnly={readOnly}
          warnings={warnings}
          previewBeside={wide}
          onBack={narrow ? () => draft.select(null) : undefined}
        />
      )}
      {wide && <PreviewPanel client={client} draft={draft} />}
    </div>
  );
}
