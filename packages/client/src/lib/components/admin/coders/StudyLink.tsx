import { useState } from "react";
import type { LinkResponse, SessionItem } from "@annotinder/contracts";
import { History } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { RowMenu } from "../../lists/RowMenu";
import { CopyLink, LinkStatusBadge } from "../links/CopyLink";
import { EarlierLinksDialog } from "../links/EarlierLinksDialog";
import { LinksPerValueDialog } from "../links/LinksPerValue";
import { listedParams } from "../links/paramValues";
import { RecruiterDialog } from "../links/RecruiterDialog";
import { useLinkActions } from "../links/useLinkActions";
import { useStudyLinks } from "../links/useStudyLinks";

/**
 * The link coders join by, at the top of the Coders page: copy it, its
 * status, and its menu (a new link, revoking, reopening, the earlier
 * links); for a crowd, a link per value of a URL parameter and the
 * recruiter page. Before the first deploy, that deploying makes it.
 */
export function StudyLink({ client, onOpenDeploy }: { client: ResearcherApi; onOpenDeploy: () => void }) {
  const { loading, deployed, study, session, linkOf, active, retired } = useStudyLinks(client);
  if (loading) return null;
  const link = active[0];
  return (
    <div data-guide="study-link" className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">Link</span>
      {link ? (
        <>
          <CopyLink link={linkOf(link)} disabled={!!link.revokedAt} />
          <LinkStatusBadge link={link} />
        </>
      ) : deployed ? (
        <span className="text-muted-foreground">No active link: deploying makes a new one.</span>
      ) : (
        <span className="text-muted-foreground">
          Your study gets its link when you deploy it.{" "}
          <button type="button" onClick={onOpenDeploy} className="text-primary underline underline-offset-4">
            Open Deploy
          </button>
        </span>
      )}
      {(link || retired.length > 0) && <LinkMenu client={client} link={link} retired={retired} />}
      <HelpButton topic="links" label="Help: the study's link">
        The first deploy makes the study&apos;s link. Revoking it stops new coders from joining; coders who started keep
        working. A new link replaces it: the old one stops working.
      </HelpButton>
      {link && study?.kind === "crowd" && (
        <CrowdLinkButtons client={client} publicId={study.publicId} url={linkOf(link)} session={session} />
      )}
    </div>
  );
}

/** The link's menu: its actions, and the earlier links, if any. */
function LinkMenu({
  client,
  link,
  retired,
}: {
  client: ResearcherApi;
  link: LinkResponse | undefined;
  retired: LinkResponse[];
}) {
  const [open, setOpen] = useState(false);
  const [showRetired, setShowRetired] = useState(false);
  const { actions, error } = useLinkActions(client, link);
  const earlier = { label: `Earlier links (${retired.length})`, icon: History, onSelect: () => setShowRetired(true) };
  return (
    <>
      <RowMenu
        label="Link actions"
        actions={retired.length > 0 ? [...actions, earlier] : actions}
        open={open}
        onOpenChange={setOpen}
      />
      {error && <span className="text-xs text-destructive">{error.message}</span>}
      {showRetired && <EarlierLinksDialog links={retired} onClose={() => setShowRetired(false)} />}
    </>
  );
}

/** A crowd's: the link per value of a URL parameter (with listed values), and the recruiter page, each in a dialog. */
function CrowdLinkButtons({
  client,
  publicId,
  url,
  session,
}: {
  client: ResearcherApi;
  publicId: string;
  url: string;
  session: SessionItem | null;
}) {
  const [dialog, setDialog] = useState<"values" | "recruiter" | null>(null);
  const close = () => setDialog(null);
  return (
    <span className="ml-auto flex gap-2">
      {listedParams(session).length > 0 && (
        <Button size="xs" variant="outline" onClick={() => setDialog("values")}>
          Link with values…
        </Button>
      )}
      <Button size="xs" variant="outline" data-guide="recruiter" onClick={() => setDialog("recruiter")}>
        Recruiter page
      </Button>
      {dialog === "values" && <LinksPerValueDialog session={session} link={url} onClose={close} />}
      {dialog === "recruiter" && <RecruiterDialog client={client} publicId={publicId} onClose={close} />}
    </span>
  );
}
