import { useState } from "react";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { HelpButton } from "../../help/HelpButton";
import { LinkTable } from "./links/LinkTable";
import { LinksPerValue } from "./links/LinksPerValue";
import { RecruiterSection } from "./links/RecruiterSection";
import { useStudyLinks } from "./links/useStudyLinks";

interface LinksPanelProps {
  client: ResearcherApi;
}

/**
 * The Links page (docs/architecture.md §7): the study's link, which the
 * first deploy makes, with revoking, reopening and renewing it; for a
 * crowd, the recruiter page. Retired links are kept, never deleted: coders and their answers refer to the
 * link they came from.
 */
export function LinksPanel({ client }: LinksPanelProps) {
  const { loading, deployed, study, session, urlParams, linkOf, active, retired } = useStudyLinks(client);
  const [showRetired, setShowRetired] = useState(false);
  // A team signs in: only the coders' addresses may code
  const team = study?.kind === "team";

  return (
    <div className="flex flex-col gap-6">
      <section data-guide="links" className="flex flex-col gap-2">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Links
          <HelpButton label="About links">
            The first deploy makes the study&apos;s link. Revoking it stops new coders from joining; coders who already
            started keep working. Renewing gives it a new secret, so the old link stops working.
          </HelpButton>
          <HelpButton topic="links" label="Help: links" />
        </h2>
        {urlParams.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Links take these URL parameters (filled in by whoever shares them, e.g. a panel):{" "}
            <span className="font-mono">{urlParams.join("&")}</span>. Any link also takes an optional{" "}
            <span className="font-mono">source=…</span> ($session.source).
          </p>
        )}
        {team && (
          <div className="rounded-md border border-amber-500 bg-amber-500/10 p-2.5 text-xs">
            Coders sign in with the email address you added them by (the Coders page has the addresses). They find the
            study on their Code page; the link leads there too. Other email addresses get &quot;This email address has
            no access to this study&quot;.
          </div>
        )}
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading links...</p>
        ) : active.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {deployed ? "The study has no active link." : "Deploy the design to get its link."}
          </p>
        ) : (
          <LinkTable client={client} links={active} linkOf={linkOf} />
        )}
      </section>

      {active.length > 0 && (
        <LinksPerValue session={session} links={active.map((l) => ({ label: l.label ?? "", link: linkOf(l) }))} />
      )}

      {study?.kind === "crowd" && <RecruiterSection client={client} publicId={study.publicId} />}

      {retired.length > 0 && (
        <section className="flex flex-col gap-2">
          <button
            type="button"
            className="w-fit cursor-pointer text-sm text-muted-foreground hover:text-foreground"
            onClick={() => setShowRetired(!showRetired)}
          >
            {showRetired ? "▾" : "▸"} Retired links ({retired.length}): they show &quot;This link is no longer
            active&quot;
          </button>
          {showRetired && <LinkTable client={client} links={retired} linkOf={linkOf} />}
        </section>
      )}
    </div>
  );
}
