import { useCoderSettings } from "../context/coderSettings";
import { useCommandMode } from "../keyboard/commandMode";

export interface ShortcutBadgeProps {
  shortcut: string;
  position?: "top-right" | "top-left" | "right";
  className?: string;
  /** A command key: shows only in command mode (Ctrl held or after /), when answer keys hide. */
  command?: boolean;
}

/**
 * Standardized absolute keyboard shortcut badge fixed to the edge of a button or icon.
 * Answer keys follow the coder setting `showShortcuts` and hide in command
 * mode; command keys show only in command mode.
 */
export function ShortcutBadge({
  shortcut,
  position = "top-right",
  className = "",
  command = false,
}: ShortcutBadgeProps) {
  const { showShortcuts } = useCoderSettings();
  const commandMode = useCommandMode();
  if (command ? !commandMode : !showShortcuts || commandMode) return null;

  const posClass =
    position === "top-right"
      ? "-top-1.5 -right-1.5"
      : position === "top-left"
        ? "-top-1.5 -left-1.5"
        : "right-1.5 top-1/2 -translate-y-1/2";

  return (
    // Hidden from screen readers: the key isn't part of the button's name
    <kbd
      aria-hidden="true"
      className={`absolute ${posClass} pointer-events-none z-20 inline-flex h-4 min-w-[1rem] items-center justify-center rounded border border-border/80 bg-background/95 px-1 font-mono text-[9px] leading-none font-semibold text-foreground shadow-xs select-none ${className}`}
    >
      {shortcut}
    </kbd>
  );
}
