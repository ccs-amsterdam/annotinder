import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { CopyLink, LinkStatusBadge } from "../links/LinkTable";
import { useStudyLinks } from "../links/useStudyLinks";

/**
 * The link coders join by, at the top of the Coders page: copy it, and its
 * status; the Links page revokes, reopens and renews it. Before the first
 * deploy, how to get it.
 */
export function StudyLink({ client, onOpenLinks }: { client: ResearcherApi; onOpenLinks: () => void }) {
  const { loading, deployed, linkOf, active } = useStudyLinks(client);
  if (loading) return null;
  const [link, ...more] = active;
  return (
    <div data-guide="study-link" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">Link</span>
      {link ? (
        <>
          <CopyLink link={linkOf(link)} disabled={!!link.revokedAt} />
          <LinkStatusBadge link={link} />
          {more.length > 0 && <span className="text-muted-foreground">and {more.length} more</span>}
        </>
      ) : (
        <span className="text-muted-foreground">{deployed ? "none active" : "deploying makes it"}</span>
      )}
      <span className="text-muted-foreground">·</span>
      <button type="button" onClick={onOpenLinks} className="text-primary hover:underline">
        Links page
      </button>
    </div>
  );
}
