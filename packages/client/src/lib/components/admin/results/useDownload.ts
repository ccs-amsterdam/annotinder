import { useState } from "react";
import { zipSync } from "fflate";
import { readRawExport } from "../../../admin/rawExport";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCodersQuery, useDeploymentQuery, useOtherCoderDetails, useStudyQuery } from "../../../admin/queries";
import {
  allChosen,
  detailsOf,
  participantHashes,
  rememberChoices,
  rememberedChoices,
  type CoderDetailChoices,
} from "../../../admin/coderDetails";
import { downloadFile } from "../../../admin/download";
import { buildDownload, downloadName } from "../../../admin/buildDownload";
import type { Format } from "./DownloadOptions";

/** What goes in the zip besides the coders' details. */
export interface TableOptions {
  withLabels: boolean;
  withReset: boolean;
  format: Format;
}

/**
 * The coders' details the researcher chose to download, one by one
 * (remembered per study in this browser); `chosen`: a choice for each.
 */
export function useCoderDetailChoices(client: ResearcherApi) {
  const other = useOtherCoderDetails(client);
  const details = detailsOf(useCodersQuery(client).data?.coders ?? [], other.deletions, other.sessions);
  const [choices, setChoices] = useState<CoderDetailChoices>(() => rememberedChoices(client.studyId ?? 0));
  const choose = (next: CoderDetailChoices) => {
    setChoices(next);
    rememberChoices(client.studyId ?? 0, next);
  };
  return { details, choices, choose, chosen: allChosen(details, choices) };
}

/**
 * Downloading: `download` builds the zip in the browser from the server's
 * raw export, `downloadRaw` saves the raw export as is. `busy`: what is
 * underway; `error`: why the last one failed.
 */
export function useDownload(client: ResearcherApi, choices: CoderDetailChoices, options: TableOptions) {
  const study = useStudyQuery(client).data;
  const deployment = useDeploymentQuery(client).data;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = study?.name ?? `study ${client.studyId}`;

  /** Runs a download, showing why it failed; nothing is busy after it. */
  async function run(steps: () => Promise<void>) {
    setError(null);
    try {
      await steps();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  /** The study's raw export, from the server (written now, or reused if nothing changed). */
  async function rawExport() {
    setBusy("Preparing the export…");
    const { url } = await client.exportResults();
    setBusy("Downloading…");
    return readRawExport(await client.downloadExport(url));
  }

  /** The tables, made from the raw export, as one zip. */
  const download = () =>
    run(async () => {
      const raw = await rawExport();
      setBusy("Making the tables…");
      const now = new Date();
      const hashes = await participantHashes(raw.coders, raw.deletions);
      const files = buildDownload(raw, {
        study: name,
        liveDesignVersionId: deployment?.designVersionId ?? null,
        ...options,
        now,
        details: { choices, hashes },
      });
      downloadFile(zipSync(files) as BlobPart, downloadName(name, now), "application/zip");
    });

  /** The raw export as is: the browser saves it from the link. */
  const downloadRaw = () => {
    setBusy("Preparing the export…");
    return run(async () => {
      const { url } = await client.exportResults();
      const a = document.createElement("a");
      a.href = url;
      a.download = "";
      a.click();
    });
  };

  return { busy, error, download, downloadRaw };
}
