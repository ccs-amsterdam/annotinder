import { useContext, useState } from "react";
import { AnswerKeysContext } from "../../../keyboard/context";
import { Check, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "cn";
import { useCoderSettings } from "../../../context/coderSettings";
import { LEADER_TIMEOUT } from "../../../keyboard/leader";
import { COMMAND_KEY, IS_MAC } from "../../../keyboard/platform";
import { MAPPINGS, mappingById, type KeyMapping } from "../../../keyboard/mappings";

/** The keys every question has, whatever the shortcut style, and what they do. */
const KEYS: [string, string][] = [
  ["← → ↑ ↓", "Move between answer options, or swipe"],
  ["Typing", "Depends on the question: a number, a search"],
];

/** The commands: the key after Ctrl (⌘) or /, and what it does. */
const COMMANDS: [string, string][] = [
  ["Enter", "Continue / done"],
  ["← or numpad 4", "Previous question"],
  ["→ or numpad 6", "Next question (when possible)"],
  ["Space", "The question's instruction (when it has one)"],
  ["0", "The first special answer, such as don't know"],
  ["- or .", "The second special answer"],
];

/**
 * The coder's keyboard settings, in the user menu's settings (docs/client.md
 * §4 "Keyboard"): the shortcuts every question has, the shortcut style (which
 * keys choose answers), and the shortcut badges on answer options.
 */
export function KeyboardSettings() {
  const { showShortcuts, setShowShortcuts, answerKeys, setAnswerKeys, keyMapping, setKeyMapping } = useCoderSettings();
  // Turned on, but the study turned them off for this question
  const allowedHere = useContext(AnswerKeysContext);
  return (
    <section className="space-y-3">
      <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Keyboard shortcuts</h4>
      <KeyList keys={KEYS} />
      <p className="text-[11px] text-foreground">Hold {COMMAND_KEY} or press / for a command, then:</p>
      <KeyList keys={COMMANDS} />
      <p className="text-[11px] text-muted-foreground">
        / is the key that types / on your keyboard, or the one on the numpad. Press it, then the command within{" "}
        {LEADER_TIMEOUT / 1000} seconds.
        {IS_MAC ? " On a Mac, / is the easiest: ⌘ with some keys is taken by the browser." : ""}
      </p>

      <Switch id="toggle-answer-keys" label="Answer with keys" on={answerKeys} onChange={setAnswerKeys} />
      {answerKeys && !allowedHere && (
        <p className="text-[11px] text-muted-foreground">This study answers these questions by clicking only.</p>
      )}
      {answerKeys && <ShortcutStyle shown={mappingById(keyMapping)} onChoose={setKeyMapping} />}
      <Switch id="toggle-shortcuts" label="Show shortcut badges" on={showShortcuts} onChange={setShowShortcuts} />
    </section>
  );
}

/** The shortcut style: a list that shows each style's description when open; closed, only the chosen style's name. */
function ShortcutStyle({ shown, onChoose }: { shown: KeyMapping; onChoose: (id: string) => void }) {
  const [choosing, setChoosing] = useState(false);
  return (
    <div className="space-y-1 border-t border-border/60 pt-2">
      <span id="shortcut-style" className="block text-xs font-medium text-foreground">
        Shortcut style
      </span>
      <Popover open={choosing} onOpenChange={setChoosing}>
        <PopoverTrigger asChild>
          <button
            type="button"
            id="shortcut-style-value"
            aria-labelledby="shortcut-style shortcut-style-value"
            className="flex h-8 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-background px-2 text-xs"
          >
            {shown.name}
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-1" role="listbox" aria-label="Shortcut style">
          {MAPPINGS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="option"
              aria-selected={m.id === shown.id}
              onClick={() => {
                onChoose(m.id);
                setChoosing(false);
              }}
              className={cn(
                "flex w-full cursor-pointer items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-muted",
                m.id === shown.id && "bg-muted/60",
              )}
            >
              <Check className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", m.id === shown.id ? "opacity-100" : "opacity-0")} />
              <span className="flex flex-col">
                <span className="text-xs font-medium">{m.name}</span>
                <span className="text-[11px] text-muted-foreground">{m.description}</span>
              </span>
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Keys and what they do, a line each. */
function KeyList({ keys }: { keys: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[11px]">
      {keys.map(([key, what]) => (
        <div key={what} className="contents">
          <dt className="font-mono whitespace-nowrap text-foreground">{key}</dt>
          <dd className="text-muted-foreground">{what}</dd>
        </div>
      ))}
    </dl>
  );
}

/** An on / off switch with its label. */
function Switch({
  id,
  label,
  on,
  onChange,
}: {
  id: string;
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between border-t border-border/60 pt-2">
      <label htmlFor={id} className="cursor-pointer text-xs font-medium text-foreground">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none ${
          on ? "bg-primary" : "bg-muted"
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition-transform ${
            on ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}
