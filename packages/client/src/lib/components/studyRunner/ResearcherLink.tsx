import { Button } from "@/components/ui/button";
import { previewUrl } from "./JoinScreen";
import { SessionNotice } from "./SessionNotice";

/**
 * A researcher of the study who opened its link without sign-in
 * (docs/coder-identity.md §5): asked once, before a session starts, as on
 * a team's join screen. Joining as a coder starts a session marked as a
 * researcher's, easy to leave out of the results.
 */
export function ResearcherLink({ studyId, onCodeAnyway }: { studyId: number | null; onCodeAnyway: () => void }) {
  return (
    <SessionNotice title="You're a researcher on this study">
      <p>Answers here count as a real coder&apos;s, in a session marked as a researcher&apos;s.</p>
      <p>To try the study without that, preview it.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={onCodeAnyway}>
          Join as a coder
        </Button>
        {studyId !== null && (
          <Button type="button" variant="outline" onClick={() => window.location.assign(previewUrl(studyId))}>
            Preview
          </Button>
        )}
      </div>
    </SessionNotice>
  );
}
