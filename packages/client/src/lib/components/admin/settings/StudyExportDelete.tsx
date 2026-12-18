import { useState } from "react";
import type { StudyResponse } from "@annotinder/contracts";
import { ResearcherApiError, errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { Download, Trash2 } from "lucide-react";
import { downloadFile } from "../../../admin/download";
import { DeleteStudyDialog } from "../studyList/DeleteStudyDialog";

// The Settings page's Study tab, at its end: the whole study as one file, and deleting it.

/** Deleting the study: a button that opens the dialog asking to confirm it. */
export function StudyDeletion({
  client,
  study,
  onDeleted,
}: {
  client: ResearcherApi;
  study: StudyResponse;
  onDeleted?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 shadow-sm">
      <h3 className="text-sm font-semibold text-destructive">Delete this study</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Permanently removes the study with its design versions, units, coders and their answers, sessions and results
        downloads.
      </p>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        className="mt-3 gap-1.5"
        onClick={() => setConfirming(true)}
      >
        <Trash2 className="h-4 w-4" />
        Delete Study
      </Button>
      {confirming && (
        <DeleteStudyDialog
          client={client}
          study={study}
          onClose={() => setConfirming(false)}
          onDeleted={() => onDeleted?.()}
        />
      )}
    </div>
  );
}

/**
 * The whole study as one file (coders and answers included), to restore it
 * or move it to another server: Create new study › From a file imports it
 * (docs/hosting.md "Moving a study"). A study ADMIN's sensitive action.
 */
export function StudyExport({ client }: { client: ResearcherApi }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const { file, bytes } = await client.exportStudy();
      downloadFile(bytes, file);
    } catch (e) {
      // A step-up login was offered (the client asks); other errors show
      if (!(e instanceof ResearcherApiError && e.stepUp)) setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <h3 className="flex items-center gap-1 text-sm font-semibold">
        Export the whole study
        <HelpButton label="About the study export">
          One file with everything: units, design versions, links, coders and their answers. Import it with Create new
          study › From a file, on this or another AnnoTinder server (the same release or a newer one). It holds
          coders&apos; data: keep it as safe as the study. For an analysis, use the download on the Results page.
        </HelpButton>
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">To back up the study, or move it to another server.</p>
      <Button type="button" variant="outline" size="sm" className="mt-3 gap-1.5" disabled={busy} onClick={download}>
        <Download className="h-4 w-4" />
        {busy ? "Exporting..." : "Export study"}
      </Button>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}
