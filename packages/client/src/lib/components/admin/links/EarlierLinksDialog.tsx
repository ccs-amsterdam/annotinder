import type { LinkResponse } from "@annotinder/contracts";
import { formatWhen } from "../../../admin/format";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * The study's earlier (retired) links: kept, never deleted, since coders
 * and their answers refer to the link they came from. They take no new
 * coders; coders who started keep working.
 */
export function EarlierLinksDialog({ links, onClose }: { links: LinkResponse[]; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Earlier links</DialogTitle>
          <DialogDescription>
            They show &quot;This link is no longer active&quot;. Coders who started with one keep working.
          </DialogDescription>
        </DialogHeader>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1 pr-2 font-medium">Made</th>
              <th className="py-1 pr-2 font-medium">Retired</th>
              <th className="py-1 font-medium">Uses</th>
            </tr>
          </thead>
          <tbody>
            {links.map((link) => (
              <tr key={link.id} className="border-t border-border">
                <td className="py-1 pr-2 whitespace-nowrap">{formatWhen(link.created)}</td>
                <td className="py-1 pr-2 whitespace-nowrap">{formatWhen(link.retiredAt)}</td>
                <td className="py-1 tabular-nums">{link.uses}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  );
}
