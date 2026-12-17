import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { claimLinkPath, coderLabel, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyQuery } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCopied } from "../links/useCopied";

/**
 * "Copy claim link" for a team's coder not linked to an account
 * (docs/coder-identity.md §5): opening it makes a new link, which replaces
 * the coder's earlier one, to copy and send them.
 */
export function ClaimLinkDialog({
  client,
  coder,
  onClose,
}: {
  client: ResearcherApi;
  coder: CoderResponse;
  onClose: () => void;
}) {
  const deployment = useStudyQuery(client).data?.publicId;
  const make = useMutation({ mutationFn: () => client.makeClaimLink(coder.coder) });
  const { mutate } = make;
  useEffect(() => mutate(), [mutate]);
  const link = make.data && deployment && `${window.location.origin}${claimLinkPath(deployment, make.data.token)}`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Claim link for {coderLabel(coder)}</DialogTitle>
          <DialogDescription>
            Whoever signs in through this link becomes this coder, with the email address they sign in with. It works
            once, for 30 days. An earlier claim link for this coder no longer works.
          </DialogDescription>
        </DialogHeader>
        {make.isError && <p className="text-xs text-destructive">{make.error.message}</p>}
        {make.isPending && <p className="text-sm text-muted-foreground">Making the link…</p>}
        {link && <CopyField link={link} />}
      </DialogContent>
    </Dialog>
  );
}

function CopyField({ link }: { link: string }) {
  const { copied, copy } = useCopied();
  return (
    <div className="flex items-center gap-2">
      <Input readOnly aria-label="Claim link" value={link} className="h-8 text-xs" onFocus={(e) => e.target.select()} />
      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => void copy(link)}>
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
