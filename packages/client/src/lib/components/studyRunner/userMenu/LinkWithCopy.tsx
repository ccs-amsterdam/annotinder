import { useState } from "react";
import { Button } from "@/components/ui/button";

/** A link to keep, with Copy. `label` names the field. */
export function LinkWithCopy({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={url}
        aria-label={label}
        onFocus={(e) => e.target.select()}
        className="h-8 min-w-0 flex-1 rounded border border-input bg-background px-2 text-xs"
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          void navigator.clipboard?.writeText(url).then(() => setCopied(true));
        }}
      >
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
