import { useRef, useState } from "react";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { studyInvite } from "@annotinder/contracts";
import { useDesignVersionsQuery, useDesignVersionQuery, useDeploymentQuery, useStudyQuery } from "../../admin/queries";
import { describeVersions, draftMadeMeanwhile, editorMode, type OpenVersion } from "../../design/versions";
import { DesignEditor, type SaveFn } from "./DesignEditor";
import { DesignStatusBanner } from "./DesignStatusBanner";
import { DesignVersionsDialog } from "./DesignVersionsDialog";
import { UnsavedChangesDialog } from "./UnsavedChangesDialog";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clearBackup, type DesignBackup } from "../../design/localBackup";
import { useOpenVersion } from "./useOpenVersion";
import { useUnsavedGuard } from "./useUnsavedGuard";
import { useVersionActions } from "./useVersionActions";

interface DesignManagerProps {
  client: ResearcherApi;
  /** Callback to notify parent (AdminApp) if there are unsaved changes */
  onDirtyChange?: (isDirty: boolean) => void;
  /** Receives the editor's save function, so the parent can save before navigating away. */
  registerSave?: (save: SaveFn | null) => void;
  /** Version to open first (e.g. from the overview); null opens the current version. */
  initialVersionId?: number | null;
  /** Unsaved edits from an earlier session to continue with (localBackup.ts), on the current version. */
  restore?: DesignBackup | null;
  /** The version to open by its number (v1, v2, ...: the URL's `?version=`), if not `initialVersionId`. */
  initialVersion?: number;
  /** The open version changed: its number, or undefined for the current version (the URL follows). */
  onVersionChange?: (version: number | undefined) => void;
  /** To the Deploy page (deploying happens there). */
  onOpenDeploy?: () => void;
  /** To the Units page. */
  onOpenUnits?: () => void;
}

/**
 * The Design page (the design editor): one editor on the current version, a banner saying how it
 * relates to what coders use, and the versions dialog.
 *
 * Versions (docs/client.md §7): coders get the *live* version
 * (the deployment's design version), the editor works on the *draft* (the latest
 * version, if not yet deployed), and everything else is read-only history.
 * Deploying (on the Deploy page) makes the draft live, which also freezes it.
 */
export function DesignManager({
  client,
  onDirtyChange,
  registerSave,
  initialVersionId = null,
  restore = null,
  initialVersion,
  onVersionChange,
  onOpenDeploy,
  onOpenUnits,
}: DesignManagerProps) {
  const studyId = client.studyId ?? 0;
  const designVersionsQuery = useDesignVersionsQuery(client);
  const deploymentQuery = useDeploymentQuery(client);
  const designVersions = designVersionsQuery.data ?? [];
  const versions = describeVersions(designVersions, deploymentQuery.data?.designVersionId ?? null);
  const shown = useOpenVersion(
    designVersionsQuery.data,
    versions,
    { restore, initialVersionId, initialVersion },
    onVersionChange,
  );
  const { openId } = shown;
  // The backup is used by the first editor only: later ones start from what is saved
  const [pendingRestore, setPendingRestore] = useState(restore);
  const openQuery = useDesignVersionQuery(client, openId);
  const studyQuery = useStudyQuery(client);
  const study = studyQuery.data ?? null;

  // Bumped when the open version's content is replaced underneath the editor (restore)
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [versionsDialogOpen, setVersionsDialogOpen] = useState(false);

  // Unsaved changes tracking
  const saveRef = useRef<SaveFn | null>(null);
  const [isDirty, setIsDirtyInternal] = useState(false);
  function setIsDirty(dirty: boolean) {
    setIsDirtyInternal(dirty);
    shown.pin(dirty);
    onDirtyChange?.(dirty);
  }
  const guard = useUnsavedGuard(
    isDirty,
    () => saveRef.current?.(),
    () => {
      clearBackup(studyId);
      setIsDirty(false);
    },
  );
  /** Opens a version (null: the current one) in a new editor: what was open was replaced or is gone. */
  function reopen(id: number | null) {
    setIsDirty(false);
    shown.choose(id);
    setEditorEpoch((n) => n + 1);
  }
  const { restoreVersion, deleteDraft } = useVersionActions({
    client,
    versions,
    request: guard.request,
    unsavedDraft: isDirty && openId === versions.draftId,
    onRestored: reopen,
    onDraftDeleted: () => {
      setVersionsDialogOpen(false);
      clearBackup(studyId);
      reopen(null);
    },
  });

  const openVersion = openId === null ? null : (openQuery.data ?? null);
  const open: OpenVersion = { id: openId, immutable: openVersion?.immutable, pinned: shown.pinned };
  const mode = editorMode(open, versions);
  const openNumber = openId === null ? null : (versions.numberOf(openId) ?? designVersions.length + 1);
  const liveNumber = versions.liveId === null ? null : versions.numberOf(versions.liveId);
  const draftNumber = versions.draftId === null ? null : versions.numberOf(versions.draftId);

  function viewVersion(id: number) {
    guard.request(() => shown.choose(id === versions.currentId ? null : id));
  }

  const loadError =
    (study ? null : studyQuery.error) ??
    (designVersionsQuery.data ? null : designVersionsQuery.error) ??
    (deploymentQuery.data !== undefined ? null : deploymentQuery.error) ??
    (openId !== null && !openVersion ? openQuery.error : null);
  if (loadError) {
    // A version that can't be opened (e.g. deleted since): the current one can
    const toCurrent = shown.selectedId !== null ? () => shown.choose(null) : undefined;
    return <LoadError error={loadError} onOpenCurrent={toCurrent} />;
  }

  // The study too: once its first deploy fixed who codes, the editor shows that kind only
  if (
    !study ||
    shown.fromUrl ||
    designVersionsQuery.isLoading ||
    deploymentQuery.isLoading ||
    (openId !== null && !openVersion)
  ) {
    return <DesignLoading />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-hidden">
        <DesignEditor
          key={`${openId ?? "new"}:${editorEpoch}`}
          client={client}
          invite={studyInvite(study.coderKind, study.crowd)}
          version={openVersion}
          versionNumber={openId === null ? null : versions.numberOf(openId)}
          mode={mode}
          registerSave={(save) => {
            saveRef.current = save;
            registerSave?.(save);
          }}
          banner={
            <DesignStatusBanner
              mode={mode}
              openNumber={openNumber}
              liveNumber={liveNumber}
              draftNumber={draftNumber}
              onRestore={openId !== null ? () => void restoreVersion(openId) : undefined}
              onBackToCurrent={() => viewVersion(versions.currentId ?? -1)}
              onOpenDeploy={onOpenDeploy}
            />
          }
          onDirtyChange={setIsDirty}
          onOpenVersions={() => setVersionsDialogOpen(true)}
          onSaved={(saved) => {
            setIsDirty(false);
            shown.choose(saved.id);
          }}
          restore={pendingRestore}
          onRestored={() => setPendingRestore(null)}
          newerDraft={draftMadeMeanwhile(open, designVersions, versions)}
          onOpenUnits={onOpenUnits}
          onReload={async () => {
            await openQuery.refetch();
            clearBackup(studyId);
            setIsDirty(false);
            setEditorEpoch((n) => n + 1);
          }}
        />
      </div>

      <DesignVersionsDialog
        open={versionsDialogOpen}
        onClose={() => setVersionsDialogOpen(false)}
        designVersions={designVersions}
        versions={versions}
        openId={openId}
        onView={viewVersion}
        onRestore={(id) => void restoreVersion(id)}
        onDeleteDraft={() => void deleteDraft()}
      />

      <UnsavedChangesDialog {...guard.dialog} />
    </div>
  );
}

/** The Design page while the design loads. */
function DesignLoading() {
  return (
    <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
      Loading design...
    </div>
  );
}

/** The design (its versions, or the one to open) couldn't be loaded. */
function LoadError({ error, onOpenCurrent }: { error: Error; onOpenCurrent?: () => void }) {
  return (
    <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm">
      <p className="flex items-center gap-2 text-destructive">
        <AlertCircle className="h-5 w-5 shrink-0" />
        Could not load the design: {error.message}
      </p>
      {onOpenCurrent && (
        <Button size="sm" variant="outline" onClick={onOpenCurrent}>
          Open the current version
        </Button>
      )}
    </div>
  );
}
