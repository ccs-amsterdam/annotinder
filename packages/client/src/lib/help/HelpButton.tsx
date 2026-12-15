import { useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { cn } from "cn";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { openHelp, parseHelpTarget } from "./helpStore";
import { helpTopic } from "./topics";

type HelpButtonProps = {
  /** What the icon is called for screen readers, e.g. "Help: sets". */
  label: string;
  /** Text next to the icon; left out: the icon alone. */
  text?: string;
  align?: "start" | "center" | "end";
  className?: string;
} & (
  | { /** The help topic (`topic` or `topic#heading`, a file in ./topics). */ topic: string; children?: ReactNode }
  | { topic?: undefined; children: ReactNode }
);

/**
 * A help icon (docs/client.md §7): it opens a short popover, on click or
 * from the keyboard. Its text is `children`, or else the topic's title and
 * summary; with a topic, the popover ends with "More in help", which opens
 * the help on it.
 */
export function HelpButton({ label, text, align = "start", className, topic, children }: HelpButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={text ? undefined : label}
          className={cn(
            "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full align-middle text-muted-foreground transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            text && "text-xs",
            className,
          )}
        >
          <CircleHelp className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {text}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        aria-label={label}
        className="flex w-80 flex-col gap-2 p-3 text-xs leading-relaxed text-muted-foreground"
      >
        {children ?? <TopicSummary topic={topic!} />}
        {topic && (
          <button
            type="button"
            className="cursor-pointer self-start font-medium text-primary hover:underline"
            onClick={() => {
              setOpen(false);
              openHelp(topic);
            }}
          >
            More in help
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** A topic's title and one-sentence summary. */
function TopicSummary({ topic }: { topic: string }) {
  const found = helpTopic(parseHelpTarget(topic).slug);
  if (!found) return null;
  return (
    <p>
      <span className="font-medium text-foreground">{found.title}.</span> {found.summary}
    </p>
  );
}

/** A link in a sentence that opens the help on a topic (`topic` or `topic#heading`). */
export function HelpLink({ topic, className, children }: { topic: string; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => openHelp(topic)}
      className={cn("cursor-pointer text-xs text-primary hover:underline", className)}
    >
      {children}
    </button>
  );
}
