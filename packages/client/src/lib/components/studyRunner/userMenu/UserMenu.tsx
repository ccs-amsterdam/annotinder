import { useRef, useState } from "react";
import { CircleUserRound } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMenuKeys } from "../../../keyboard/hooks";
import { SettingsDialog } from "./SettingsDialog";
import { StopForGoodDialog } from "./StopForGoodDialog";
import { StopForNowDialog, type WayBack } from "./StopForNowDialog";

type Choice = "settings" | "stop_for_now" | "stop_for_good";

const ITEMS: { choice: Choice; title: string; detail: string }[] = [
  { choice: "settings", title: "Settings", detail: "Light or dark, and the keyboard shortcuts." },
  { choice: "stop_for_now", title: "Stop for now", detail: "Continue later where you left off." },
  { choice: "stop_for_good", title: "Stop for good", detail: "End the study for you. Your answers so far are kept." },
];

/**
 * The coding screen's user menu (docs/client.md §4): who the coder is, their
 * settings, and their ways out of the study (docs/coder-identity.md §8):
 * stop for now (and how to continue), or stop for good.
 */
export function UserMenu({
  identity,
  wayBack,
  onStopForGood,
  waitingForConnection = false,
}: {
  /** Who the coder is in this session (`coderIdentity`). */
  identity: string;
  wayBack: WayBack;
  onStopForGood: () => Promise<void>;
  waitingForConnection?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useMenuKeys(open || choice !== null);

  const choose = (next: Choice) => {
    setOpen(false);
    setChoice(next);
  };
  const dialog = (of: Choice) => ({
    open: choice === of,
    onClose: () => setChoice(null),
    // A closed dialog gives the focus back to the menu's button
    onClosed: (event: Event) => {
      event.preventDefault();
      trigger.current?.focus();
    },
  });

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            ref={trigger}
            type="button"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-bar-foreground transition-colors hover:bg-bar-foreground/15"
            title="User menu"
            aria-label="User menu"
          >
            <CircleUserRound className="h-4 w-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-1.5 shadow-lg">
          <p className="truncate border-b border-border/80 px-2.5 pt-1 pb-2 text-sm font-medium" title={identity}>
            {identity}
          </p>
          {ITEMS.map((item) => (
            <MenuItem key={item.choice} title={item.title} detail={item.detail} onClick={() => choose(item.choice)} />
          ))}
        </PopoverContent>
      </Popover>
      <SettingsDialog {...dialog("settings")} />
      <StopForNowDialog {...dialog("stop_for_now")} wayBack={wayBack} />
      <StopForGoodDialog
        {...dialog("stop_for_good")}
        waitingForConnection={waitingForConnection}
        onStop={onStopForGood}
      />
    </>
  );
}

function MenuItem({ title, detail, onClick }: { title: string; detail: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer flex-col items-start rounded-md px-2.5 py-2 text-left hover:bg-muted"
    >
      <span className="text-sm font-medium text-foreground">{title}</span>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </button>
  );
}
