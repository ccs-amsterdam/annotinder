import { Button } from "@/components/ui/button";
import { SessionNotice } from "./SessionNotice";

/** The study's preview in the researcher pages. */
const previewUrl = (studyId: number) => `/research/studies/${studyId}/preview`;

/**
 * A researcher of the study who opened its link without sign-in
 * (docs/coder-identity.md §5): asked once, before a session starts. Coding anyway starts a session
 * marked as a researcher's, easy to leave out of the results.
 */
export function ResearcherLink({ studyId, onCodeAnyway }: { studyId: number | null; onCodeAnyway: () => void }) {
  return (
    <SessionNotice title="You're a researcher in this study">
      <p>Answers here count as a real coder.</p>
      <p>To try the study without that, preview it. A session you code anyway is marked as a researcher&apos;s.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {studyId !== null && (
          <Button type="button" onClick={() => window.location.assign(previewUrl(studyId))}>
            Preview instead
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCodeAnyway}>
          Code anyway
        </Button>
      </div>
    </SessionNotice>
  );
}
