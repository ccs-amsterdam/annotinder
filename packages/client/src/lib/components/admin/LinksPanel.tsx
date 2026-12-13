import { useState } from "react";
import {
  designItems,
  joinSignup,
  linkParamPlaceholders,
  linkParams,
  sessionItem,
  type LinkResponse,
  type TopLevelItem,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import {
  useCurrentDistribution,
  useDesignVersionQuery,
  useDeploymentQuery,
  useLinksQuery,
  useStudyQuery,
  useLiveJoin,
} from "../../admin/queries";
import { HelpButton } from "../../help/HelpButton";
import { InfoTip } from "@/components/ui/info-tip";
import { codeLinkWithParams } from "../../session/coderSession";
import { LinkTable } from "./links/LinkTable";
import { LinksPerValue } from "./links/LinksPerValue";
import { RecruiterSection } from "./links/RecruiterSection";

interface LinksPanelProps {
  client: ResearcherApi;
}

/**
 * The Links page (docs/architecture.md §7): the study's link, which the
 * first deploy makes (in a Mixed study a link per way of getting units),
 * with revoking, reopening and renewing it; while coders join by a link,
 * the recruiter page. Retired links are kept, never deleted: coders and their answers refer to the
 * link they came from.
 */
export function LinksPanel({ client }: LinksPanelProps) {
  const linksQuery = useLinksQuery(client);
  const deployment = useDeploymentQuery(client).data;
  // Links name the study by its public id
  const publicId = useStudyQuery(client).data?.publicId ?? "";
  const version = useDesignVersionQuery(client, deployment?.designVersionId ?? null).data;
  const items = (version ? designItems(version) : []) as TopLevelItem[];
  const session = sessionItem(items);
  // How coders join now: what the link does
  const join = useLiveJoin(client) ?? null;
  const mixed = useCurrentDistribution(client)?.mode === "mixed";
  const [showRetired, setShowRetired] = useState(false);

  // The URL parameters a link takes, with placeholders the panel (or the researcher) fills in.
  const urlParams = linkParamPlaceholders(linkParams(session, join));
  const linkOf = (link: LinkResponse) => codeLinkWithParams(publicId, link.secret, urlParams);
  // Coders sign in: only the coders' addresses may code, unless anyone can sign up
  const signIn = join?.signIn === true;
  const signup = joinSignup(join).open;
  const links = linksQuery.data ?? [];
  const active = links.filter((l) => !l.retiredAt);
  const retired = links.filter((l) => l.retiredAt);

  return (
    <div className="flex flex-col gap-6">
      <section data-guide="links" className="flex flex-col gap-2">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Links
          <InfoTip label="About links">
            The first deploy makes the study&apos;s link. Revoking it stops new coders from joining; coders who already
            started keep working. Renewing gives it a new secret, so the old link stops working.
          </InfoTip>
          <HelpButton topic="links" label="Help: links" />
        </h2>
        {urlParams.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Links take these URL parameters (filled in by whoever shares them, e.g. a panel):{" "}
            <span className="font-mono">{urlParams.join("&")}</span>. Any link also takes an optional{" "}
            <span className="font-mono">source=…</span> ($session.source).
          </p>
        )}
        {signIn && (
          <div className="rounded-md border border-amber-500 bg-amber-500/10 p-2.5 text-xs">
            {signup
              ? "Coders sign in: anyone with the link can sign up (Settings says who)."
              : 'Coders sign in with the email address you added them by (the Coders page has the addresses). Other email addresses get "This email address has no access to this study".'}
          </div>
        )}
        {linksQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading links...</p>
        ) : active.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {deployment ? "The study has no active link." : "Deploy the design to get its link."}
          </p>
        ) : (
          <LinkTable client={client} links={active} linkOf={linkOf} ways={mixed} />
        )}
      </section>

      {active.length > 0 && (
        <LinksPerValue session={session} links={active.map((l) => ({ label: l.label ?? "", link: linkOf(l) }))} />
      )}

      {join?.signIn === false && <RecruiterSection client={client} publicId={publicId} />}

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
          {showRetired && <LinkTable client={client} links={retired} linkOf={linkOf} ways={mixed} />}
        </section>
      )}
    </div>
  );
}
