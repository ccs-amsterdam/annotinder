import { useState } from "react";
import { ListTodo } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMenuKeys } from "../../../keyboard/hooks";
import type { Unanswered } from "../../../studyManager/types";
import { UnansweredPlaces } from "./UnansweredPlaces";
import { SHOW_UNANSWERED_HELP, unansweredTitle } from "./unansweredText";

interface UnansweredMenuProps {
  unanswered: Unanswered;
  /** "Show unanswered" is on: the icon is lit. */
  showing: boolean;
  onShow: () => void;
  onStop: () => void;
}

/**
 * The top bar's icon while the coder left questions or units unanswered
 * (new units in a loop they left, units opened again by a design change):
 * how many and where, and "Show unanswered", which goes from one to the next.
 */
export function UnansweredMenu({ unanswered, showing, onShow, onStop }: UnansweredMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  useMenuKeys(isOpen);
  if (unanswered.count === 0) return null;
  const title = unansweredTitle(unanswered.count);
  const pick = (action: () => void) => {
    setIsOpen(false);
    action();
  };
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-bar-foreground transition-colors hover:bg-bar-foreground/15",
            showing && "bg-bar-foreground/25",
          )}
          title={title}
          aria-label={title}
          aria-pressed={showing}
        >
          <ListTodo className="h-4 w-4" />
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">
            {unanswered.count}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3 p-3 shadow-lg">
        <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h4>
        <UnansweredPlaces places={unanswered.places} />
        <p className="text-xs text-muted-foreground">{SHOW_UNANSWERED_HELP}</p>
        {showing ? (
          <Button size="sm" variant="outline" className="w-full" onClick={() => pick(onStop)}>
            Stop showing unanswered
          </Button>
        ) : (
          <Button size="sm" className="w-full" onClick={() => pick(onShow)}>
            Show unanswered
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
