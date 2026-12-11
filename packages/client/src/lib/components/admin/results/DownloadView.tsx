import { useState } from "react";
import { Download, FileArchive } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useOverviewQuery } from "../../../admin/queries";
import { CoderDetailsChoice } from "./CoderDetailsChoice";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../../help/HelpButton";
import { CsvWarning, DownloadSettings, FormatChoice, ZipContents, type Format } from "./DownloadOptions";
import { useCoderDetailChoices, useDownload } from "./useDownload";

/**
 * Downloading the study's data (docs/client.md §7, "Results"): one zip with
 * the annotations, coders, the unit versions coded and the design's
 * variables as CSV files, and a README, built in the browser from the
 * researcher API. Coders' details go along as the researcher chooses, one
 * by one (remembered per study in this browser).
 */
export function DownloadView({ client }: { client: ResearcherApi }) {
  const overview = useOverviewQuery(client).data;
  const [withLabels, setWithLabels] = useState(true);
  const [withReset, setWithReset] = useState(false);
  const [format, setFormat] = useState<Format>("csv");
  const { details, choices, choose, chosen } = useCoderDetailChoices(client);
  const { busy, error, download, downloadRaw } = useDownload(client, choices, { withLabels, withReset, format });

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <div>
          <h2 className="flex items-center gap-1.5 text-lg font-medium">
            Download data <HelpButton topic="results" label="Help: results" />
          </h2>
          <p className="text-sm text-muted-foreground">
            {overview ? `${overview.coders.total} coders, ${overview.codings} units coded.` : "Loading…"}
          </p>
        </div>

        <div data-guide="download" className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="flex items-center gap-2 font-medium">
            <FileArchive className="h-4 w-4 text-primary" /> All data
            <ZipContents />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Button disabled={busy !== null || !chosen} onClick={() => void download()}>
              <Download className="mr-1 h-4 w-4" /> Download
            </Button>
            <FormatChoice format={format} onChange={setFormat} />
          </div>
          <CoderDetailsChoice details={details} choices={choices} onChange={choose} />
          {format === "csv" && <CsvWarning />}
          <DownloadSettings
            withLabels={withLabels}
            onWithLabels={setWithLabels}
            withReset={withReset}
            onWithReset={setWithReset}
            busy={busy !== null}
            onDownloadRaw={() => void downloadRaw()}
          />
          {busy && <p className="text-sm text-muted-foreground">{busy}</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      </section>
    </div>
  );
}
