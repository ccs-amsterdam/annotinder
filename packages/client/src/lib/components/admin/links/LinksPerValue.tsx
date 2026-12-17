import { useState } from "react";
import type { SessionItem } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { listedParams, withValue } from "./paramValues";
import { useCopied } from "./useCopied";

/**
 * A link per value of a URL parameter with listed values, e.g. one per
 * school to send around (docs/architecture.md §7). Built here from the
 * study's link: nothing is stored. Other URL parameters keep their
 * placeholders.
 */
export function LinksPerValueDialog({
  session,
  link,
  onClose,
}: {
  session: SessionItem | null;
  link: string;
  onClose: () => void;
}) {
  const params = listedParams(session);
  const [param, setParam] = useState(params[0]?.name ?? null);
  const { copied, copy } = useCopied();
  const chosen = params.find((p) => p.name === param);
  const rows = (chosen?.values ?? []).map((v) => {
    const value = String(v.value);
    return { value, link: withValue(link, chosen!, value) };
  });
  const text = rows.map((r) => `${r.value}\t${r.link}`).join("\n");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Link with values</DialogTitle>
          <DialogDescription>
            The study&apos;s link with a URL parameter filled in, one per value. Nothing is stored.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          {params.length > 1 &&
            params.map((p) => (
              <Button
                key={p.name}
                type="button"
                size="sm"
                variant={param === p.name ? "default" : "outline"}
                onClick={() => setParam(p.name)}
              >
                {p.name}
              </Button>
            ))}
          {rows.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={() => void copy(text)}>
              {copied ? "Copied" : `Copy all ${rows.length} (tab separated)`}
            </Button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <tbody>
              {rows.slice(0, 200).map((r) => (
                <tr key={r.link} className="border-t border-border">
                  <td className="py-1 pr-2 font-mono">{r.value}</td>
                  <td className="py-1 font-mono break-all text-muted-foreground">{r.link}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
