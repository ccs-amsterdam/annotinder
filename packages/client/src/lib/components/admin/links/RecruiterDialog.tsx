import { Check, Copy, ExternalLink, KeyRound, Power } from "lucide-react";
import type { RecruiterPage } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { recruiterPageUrl } from "../../../api/recruiterView";
import { useRecruiterPageMutations, useRecruiterPageQuery } from "../../../admin/queries";
import { formatWhen } from "../../../admin/format";
import { useConfirm } from "../../../hooks/useConfirm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCopied } from "./useCopied";

/**
 * The recruiter page of a crowd's study (contracts recruiter.ts): a read-only page
 * for whoever recruits its participants, at a secret address. Here it is
 * made, given a new address, or turned off.
 */
export function RecruiterDialog({
  client,
  publicId,
  onClose,
}: {
  client: ResearcherApi;
  publicId: string;
  onClose: () => void;
}) {
  const page = useRecruiterPageQuery(client);
  const { create, renew, remove } = useRecruiterPageMutations(client);
  const error = create.error ?? renew.error ?? remove.error;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Recruiter page</DialogTitle>
          <DialogDescription>
            A page for whoever recruits participants, such as a panel company. It shows the study&apos;s public title,
            the link with its URL parameters, where participants are sent at the end, and how many started, finished or
            were screened out. No answers, nothing about who the participants are. Anyone with its address can open it.
          </DialogDescription>
        </DialogHeader>
        {page.isLoading ? null : page.data ? (
          <PageAddress
            url={recruiterPageUrl(publicId, page.data.secret)}
            page={page.data}
            busy={renew.isPending || remove.isPending}
            onRenew={() => renew.mutate()}
            onTurnOff={() => remove.mutate()}
          />
        ) : (
          <Button className="self-start" size="sm" disabled={create.isPending} onClick={() => create.mutate()}>
            Make a recruiter page
          </Button>
        )}
        {error && <p className="text-xs text-destructive">{error.message}</p>}
      </DialogContent>
    </Dialog>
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
