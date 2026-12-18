import type { ReactNode } from "react";
import type { CodersSetup, LinkParam, StudyKind } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDeploymentVersionsQuery } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { CopyLink } from "../links/CopyLink";
import { useStudyLinks } from "../links/useStudyLinks";

/**
 * Under "The study is live": how coders join, by who they are (a crowd by
 * the link, with the ids and URL parameters it must carry; a team on their
 * Code page or by the link), with the link to copy. After the first
 * deploy, only the link.
 */
export function HowCodersJoin({ client, onOpenCoders }: { client: ResearcherApi; onOpenCoders: () => void }) {
  const { study, setup, params, linkOf, active } = useStudyLinks(client);
  const deploys = useDeploymentVersionsQuery(client).data?.length ?? 0;
  const link = active[0];
  if (!study || !link) return null;
  const url = linkOf(link);
  if (link.revokedAt) return <p className="text-muted-foreground">The link is revoked: new coders can&apos;t join.</p>;
  if (deploys > 1) return <LinkLine url={url} />;
  return (
    <div data-guide="how-coders-join" className="flex flex-col gap-1.5">
      <p>{joinText(study.kind, setup)}</p>
      <LinkLine url={url} />
      {study.kind === "crowd" && <ParamsNote params={params} />}
      <Button variant="link" className="h-auto self-start p-0 underline" onClick={onOpenCoders}>
        More on the Coders page
      </Button>
    </div>
  );
}

/** How coders join, in a sentence: by the deployed Coders setup. */
function joinText(kind: StudyKind, setup: CodersSetup | null): string {
  if (kind === "crowd") return "Share this link:";
  if (!setup?.selfSignUp) return "Coders you added find the study on their Code page, or open this link and sign in:";
  const domain = setup.selfSignUp.emailDomain;
  return `Anyone with this link can join${domain ? ` with an address at ${domain}` : ""}:`;
}

function LinkLine({ url }: { url: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 truncate rounded bg-muted px-1.5 py-0.5 text-xs">{url}</code>
      <CopyLink link={url} />
    </div>
  );
}

/** What a crowd's link must carry: the participant id and the required URL parameters; else, that it needs nothing. */
function ParamsNote({ params }: { params: LinkParam[] }) {
  const id = params.find((p) => p.participantId);
  const required = params.filter((p) => p.required && !p.participantId);
  if (!id && required.length === 0) return <p className="text-muted-foreground">Anyone with the link can join</p>;
  return (
    <ul className="list-disc pl-5 text-muted-foreground">
      {id && (
        <li>
          Add each participant&apos;s id: <Mono>{id.key}=&lt;participant id&gt;</Mono> (your panel usually fills this
          in).
        </li>
      )}
      {required.length > 0 && (
        <li>
          Fill in {required.length === 1 ? "this URL parameter" : "these URL parameters"}:{" "}
          {required.map((p, i) => (
            <span key={p.key}>
              {i > 0 && ", "}
              <Mono>{p.key}</Mono>
            </span>
          ))}
          . Without {required.length === 1 ? "it" : "them"} the link doesn&apos;t start.
        </li>
      )}
    </ul>
  );
}

const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-xs">{children}</span>;
