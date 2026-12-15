import { Check, Copy, ExternalLink, KeyRound, Power } from "lucide-react";
import type { RecruiterPage } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { recruiterPageUrl } from "../../../api/recruiterView";
import { useRecruiterPageMutations, useRecruiterPageQuery } from "../../../admin/queries";
import { formatWhen } from "../../../admin/format";
import { useConfirm } from "../../../hooks/useConfirm";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../../help/HelpButton";
import { useCopied } from "./useCopied";

/**
 * The recruiter page of a study coders join by a link (contracts recruiter.ts): a read-only page
 * for whoever recruits its participants, at a secret address. Here it is
 * made, given a new address, or turned off.
 */
export function RecruiterSection({ client, publicId }: { client: ResearcherApi; publicId: string }) {
  const page = useRecruiterPageQuery(client);
  const { create, renew, remove } = useRecruiterPageMutations(client);
  const error = create.error ?? renew.error ?? remove.error;
  return (
    <section data-guide="recruiter" className="flex flex-col gap-2">
      <h2 className="flex items-center gap-1.5 text-lg font-medium">
        Recruiter page
        <HelpButton label="About the recruiter page">
          A page for whoever recruits participants, such as a panel company or a research assistant. It shows the
          study&apos;s public title, the link with its URL parameters, where participants are sent at the end, and how
          many started, finished or were screened out. No answers and nothing about who the participants are. Anyone
          with its address can open it, without signing in.
        </HelpButton>
      </h2>
      {page.isLoading ? null : page.data ? (
        <PageAddress
          url={recruiterPageUrl(publicId, page.data.secret)}
          page={page.data}
          busy={renew.isPending || remove.isPending}
          onRenew={() => renew.mutate()}
          onTurnOff={() => remove.mutate()}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-muted-foreground">
            Share the study&apos;s link, its URL parameters, return links and progress with a recruiter.
          </p>
          <Button size="sm" variant="outline" disabled={create.isPending} onClick={() => create.mutate()}>
            Make a recruiter page
          </Button>
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error.message}</p>}
    </section>
  );
}

/** The page's address to copy or open, with a new address and turning it off (after asking). */
function PageAddress(props: {
  url: string;
  page: RecruiterPage;
  busy: boolean;
  onRenew: () => void;
  onTurnOff: () => void;
}) {
  const { url, page, busy, onRenew, onTurnOff } = props;
  const { copied, copy } = useCopied();
  const confirm = useConfirm();
  const ask = async (title: string, confirmLabel: string, then: () => void) => {
    const text = "The current address stops working.";
    if (await confirm({ title, text, confirmLabel, destructive: true })) then();
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <code className="text-xs break-all">{url}</code>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" variant="outline" onClick={() => void copy(url)}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy address"}
        </Button>
        <Button size="xs" variant="ghost" asChild>
          <a href={url} target="_blank" rel="noreferrer">
            <ExternalLink />
            Open
          </a>
        </Button>
        <Button
          size="xs"
          variant="ghost"
          disabled={busy}
          onClick={() => void ask("Give the recruiter page a new address?", "New address", onRenew)}
        >
          <KeyRound />
          New address
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="hover:text-destructive"
          disabled={busy}
          onClick={() => void ask("Turn the recruiter page off?", "Turn off", onTurnOff)}
        >
          <Power />
          Turn off
        </Button>
        <span className="text-xs text-muted-foreground">Made {formatWhen(page.created)}</span>
      </div>
    </div>
  );
}
