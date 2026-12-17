import type { LinkResponse } from "@annotinder/contracts";
import { Check, Copy } from "lucide-react";
import { useCopied } from "./useCopied";

/** The active link's status: open or revoked. */
export function LinkStatusBadge({ link }: { link: LinkResponse }) {
  const style = link.revokedAt ? "bg-destructive/10 text-destructive" : "bg-primary/15 text-primary";
  return (
    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${style}`}>
      {link.revokedAt ? "revoked" : "open"}
    </span>
  );
}

/** Copies a link, and says so for a moment. */
export function CopyLink({ link, disabled = false }: { link: string; disabled?: boolean }) {
  const { copied, copy } = useCopied();
  return (
    <button
      type="button"
      disabled={disabled}
      title={link}
      onClick={() => copy(link)}
      className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
