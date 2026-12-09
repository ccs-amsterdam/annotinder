import { useState } from "react";
import { renderSVG } from "uqr";
import { Check, Copy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { emailLink } from "./continueMenuText";

/** The continue link: its QR code, Copy, Email it to yourself, and New continue link. */
export function ContinueLinkPanel({ url, onNewLink }: { url: string; onNewLink: () => Promise<void> }) {
  return (
    <div className="space-y-2">
      <div
        className="mx-auto w-44 rounded bg-white p-1"
        // uqr renders an SVG of rects from the URL; no user markup is involved.
        dangerouslySetInnerHTML={{ __html: renderSVG(url) }}
      />
      <CopyableLink url={url} />
      <a href={emailLink(url)} className="flex items-center gap-1.5 text-xs text-primary hover:underline">
        <Mail className="h-3.5 w-3.5" />
        Email it to yourself
      </a>
      <p className="text-[11px] text-muted-foreground">
        Scan or open this link on your other device. Anyone with this link can continue your work, so don&apos;t share
        it.
      </p>
      <NewLinkButton onNewLink={onNewLink} />
    </div>
  );
}

function CopyableLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-1">
      <input
        readOnly
        value={url}
        aria-label="Continue link"
        className="h-8 min-w-0 flex-1 rounded border border-input bg-background px-2 text-xs"
      />
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        title="Copy link"
        aria-label="Copy link"
        onClick={() => {
          void navigator.clipboard?.writeText(url).then(() => setCopied(true));
        }}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </Button>
    </div>
  );
}

/** New continue link, after confirming that the old one stops working. */
function NewLinkButton({ onNewLink }: { onNewLink: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming)
    return (
      <Button type="button" variant="ghost" size="sm" className="px-0 text-xs" onClick={() => setConfirming(true)}>
        New continue link
      </Button>
    );
  return (
    <div className="space-y-2 rounded-md border border-border p-2 text-xs">
      <p>The old link stops working.</p>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setConfirming(false);
            void onNewLink();
          }}
        >
          Make a new link
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
