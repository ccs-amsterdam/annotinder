import type { LinkResponse } from "@annotinder/contracts";
import { Ban, Check, Copy, KeyRound, RotateCcw } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useRenewLinkSecretMutation, useRevokeLinkMutation, useReopenLinkMutation } from "../../../admin/queries";
import { formatWhen } from "../../../admin/format";
import { CODER_UNITS_LABELS } from "../../../admin/join";
import { useConfirm } from "../../../hooks/useConfirm";
import { listActions } from "../../lists/listAction";
import { RowMenu } from "../../lists/RowMenu";
import { useRowMenu } from "../../lists/useRowMenu";
import { useCopied } from "./useCopied";
import { usePage } from "../usePage";

/** The links, a row each, with its menu (docs/client.md, "Lists"); in a Mixed study with how its coders get units (`ways`). */
export function LinkTable({
  client,
  links,
  linkOf,
  ways = false,
}: {
  client: ResearcherApi;
  links: LinkResponse[];
  linkOf: (link: LinkResponse) => string;
  ways?: boolean;
}) {
  const { rows: pageRows, pager } = usePage(links);
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <th className="p-2 font-medium">Label</th>
              <th className="p-2 font-medium">Link</th>
              <th className="p-2 font-medium">Uses</th>
              <th className="p-2 font-medium">Status</th>
              <th className="p-2 font-medium">Created</th>
              <th className="p-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((link) => (
              <LinkRow key={link.id} client={client} link={link} url={linkOf(link)} way={ways} />
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </div>
  );
}

type LinkStatus = "open" | "used up" | "revoked" | "retired";

function statusOf(link: LinkResponse): LinkStatus {
  if (link.retiredAt) return "retired";
  if (link.revokedAt) return "revoked";
  if (link.maxUses !== undefined && link.uses >= link.maxUses) return "used up";
  return "open";
}

const STATUS_STYLE: Record<LinkStatus, string> = {
  open: "bg-primary/15 text-primary",
  "used up": "bg-muted text-muted-foreground",
  revoked: "bg-destructive/10 text-destructive",
  retired: "bg-muted text-muted-foreground",
};

/**
 * A link: its URL (with how its coders get units: `way`), uses (of at most) and status, and its menu: a new link
 * (a new secret), revoking, reopening. The menu opens by right-click and
 * keyboard too.
 */
function LinkRow({ client, link, url, way }: { client: ResearcherApi; link: LinkResponse; url: string; way: boolean }) {
  const revoke = useRevokeLinkMutation(client);
  const reopen = useReopenLinkMutation(client);
  const renew = useRenewLinkSecretMutation(client);
  const confirm = useConfirm();
  const { rowProps, menu } = useRowMenu();
  const status = statusOf(link);
  const error = revoke.error ?? reopen.error ?? renew.error;
  const open = status !== "revoked" && status !== "retired";
  const actions = listActions([
    {
      label: "New link…",
      icon: KeyRound,
      disabled: renew.isPending || status === "retired",
      onSelect: async () => {
        const ask = {
          title: `Make a new link for "${link.label}"?`,
          text: "The current link stops working; coders who started keep working.",
          confirmLabel: "Make a new link",
          destructive: true,
        };
        if (await confirm(ask)) renew.mutate(link.id);
      },
    },
    open && {
      label: "Revoke…",
      icon: Ban,
      destructive: true,
      disabled: revoke.isPending,
      onSelect: async () => {
        const ask = {
          title: `Revoke "${link.label}"?`,
          text: "New coders can't join with it; started coders keep working.",
          confirmLabel: "Revoke",
          destructive: true,
        };
        if (await confirm(ask)) revoke.mutate(link.id);
      },
    },
    status === "revoked" && {
      label: "Reopen",
      icon: RotateCcw,
      disabled: reopen.isPending,
      onSelect: () => reopen.mutate(link.id),
    },
  ]);

  return (
    <tr
      {...rowProps}
      className="border-b align-top last:border-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <td className="p-2 font-medium">
        {link.label}
        {way && (
          <span className="block text-xs font-normal text-muted-foreground">
            {CODER_UNITS_LABELS[link.distribution]}
          </span>
        )}
      </td>
      <td className="p-2">
        <CopyLink link={url} disabled={!open} />
      </td>
      <td className="p-2 tabular-nums">
        {link.uses}
        {link.maxUses !== undefined && <span className="text-muted-foreground"> / {link.maxUses}</span>}
      </td>
      <td className="p-2">
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[status]}`}>{status}</span>
      </td>
      <td className="p-2 whitespace-nowrap text-muted-foreground">{formatWhen(link.created)}</td>
      <td className="p-2 text-right">
        <RowMenu label={`Actions for ${link.label || "the link"}`} actions={actions} {...menu} />
        {error && <p className="mt-1 text-xs text-destructive">{error.message}</p>}
      </td>
    </tr>
  );
}

/** Copies a link, and says so for a moment. */
function CopyLink({ link, disabled }: { link: string; disabled: boolean }) {
  const { copied, copy } = useCopied();
  return (
    <button
      type="button"
      disabled={disabled}
      title={link}
      onClick={() => copy(link)}
      className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
