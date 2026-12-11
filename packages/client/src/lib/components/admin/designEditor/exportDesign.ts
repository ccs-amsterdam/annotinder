import { RELEASE, designFile, splitDesignItems, type DesignVersion, type TopLevelItem } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { codebookMarkdown } from "../../../design/codebookMarkdown";
import { downloadFile } from "../../../admin/download";

/** What the editor exports: the codebook (Markdown), or the whole design as a design file. */
export type ExportKind = "codebook" | "design";

/**
 * Downloads the design as edited now: as a codebook, or as a design file
 * (contracts version.ts) with this server's release.
 */
export async function exportDesign(
  kind: ExportKind,
  {
    client,
    items: cleanItems,
    version,
    versionNumber,
    studyName,
  }: {
    client: ResearcherApi;
    items: TopLevelItem[];
    version: DesignVersion | null | undefined;
    versionNumber: number | null | undefined;
    studyName: string | undefined;
  },
): Promise<void> {
  if (kind === "codebook") {
    downloadFile(codebookMarkdown(cleanItems, "Codebook", version?.note), "codebook.md", "text/markdown");
    return;
  }
  const server = await client.getServerVersion().catch(() => ({ release: RELEASE, commit: "unknown" }));
  const { items, session, public: info } = splitDesignItems(cleanItems);
  const file = designFile(
    { items, session, public: info, units: version?.units ?? { fields: [] }, note: version?.note ?? null },
    { name: studyName ?? "design", version: versionNumber ?? null, client: server },
  );
  downloadFile(JSON.stringify(file, null, 2), "design.json", "application/json");
}
