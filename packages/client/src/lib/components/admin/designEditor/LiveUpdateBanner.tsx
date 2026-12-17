import type { Present } from "@annotinder/contracts";
import { RefreshCw, AlertTriangle, X } from "lucide-react";
import { cn } from "cn";
import { IconButton } from "@/components/ui/icon-button";
import type { NewerSave } from "../../../design/draft";
import { listNames, newerMessage, shortName } from "../../../admin/liveText";

/**
 * At the top of the design editor: a newer version someone saved meanwhile
 * (live updates), and who else is on the Questions page (presence). Nothing
 * when neither.
 */
export function LiveUpdateBanner({
  newer,
  onDismiss,
  alsoHere,
}: {
  newer: NewerSave | null;
  onDismiss: () => void;
  /** Others on the Questions page. */
  alsoHere: Present[];
}) {
  if (!newer && alsoHere.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {newer && <NewerNotice newer={newer} onDismiss={onDismiss} />}
      {alsoHere.length > 0 && (
        <p className="px-1 text-xs text-muted-foreground">
          {listNames(alsoHere.map((p) => shortName(p.name)))} {alsoHere.length === 1 ? "is" : "are"} also on the
          Questions page
        </p>
      )}
    </div>
  );
}

function NewerNotice({ newer, onDismiss }: { newer: NewerSave; onDismiss: () => void }) {
  const Icon = newer.kept ? AlertTriangle : RefreshCw;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 rounded-md border px-2.5 py-1 text-sm ",
        newer.kept ? "border-amber-500/50 bg-amber-500/10" : "border-border bg-muted/50 text-muted-foreground",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">{newerMessage(newer)}</p>
      <IconButton icon={X} label="Dismiss" onClick={onDismiss} className="h-6 w-6" />
    </div>
  );
}
