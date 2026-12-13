import type { Present } from "@annotinder/contracts";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { describePresent, shortName } from "../../../admin/liveText";
import { pageLabel } from "../../../admin/tabs";

/** At most this many people show by name; the rest as "+n". */
const SHOWN = 3;

/** Who else is at work in the study, and on which page (presence), in the study's header. Nothing when nobody is. */
export function PresenceIndicator({ who }: { who: Present[] }) {
  if (who.length === 0) return null;
  const more = who.slice(SHOWN);
  return (
    <ul aria-label="Also active in this study" className="flex items-center gap-1">
      {who.slice(0, SHOWN).map((p) => (
        <li key={p.user}>
          <PresentChip present={p} />
        </li>
      ))}
      {more.length > 0 && (
        <li title={more.map(describePresent).join("\n")} className="px-1 text-xs text-muted-foreground">
          +{more.length}
        </li>
      )}
    </ul>
  );
}

function PresentChip({ present }: { present: Present }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="inline-flex max-w-[11rem] items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs whitespace-nowrap text-muted-foreground"
        >
          <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-leaf" />
          <span className="truncate">
            {shortName(present.name)} · {pageLabel(present.page)}
          </span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{describePresent(present)}</TooltipContent>
    </Tooltip>
  );
}
