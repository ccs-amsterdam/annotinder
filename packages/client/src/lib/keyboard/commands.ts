import type { KeyPress } from "./controller";

// The command keys (docs/client.md §4 "Keyboard"): with Ctrl (or ⌘), or
// after the leader key / (leader.ts), so they never clash with answering,
// typing a number or text, filtering, or a keyboard layout. Always on,
// whatever the shortcut style (or none). On a Mac Ctrl + arrows can belong
// to the system: Option (Alt) + arrows work too, and so does /.

const command = (press: KeyPress) => press.ctrlKey || press.metaKey;

/** Ctrl (or ⌘) + Enter: continue, done (also in a text box, where Enter is a new line). */
export const isContinue = (press: KeyPress) => press.key === "Enter" && command(press);

/** Ctrl (or Alt) + Left: the previous question. */
export const isBack = (press: KeyPress) => press.key === "ArrowLeft" && (press.ctrlKey || press.altKey);

/** Ctrl (or Alt) + Right: the next question. */
export const isForward = (press: KeyPress) => press.key === "ArrowRight" && (press.ctrlKey || press.altKey);

/** Ctrl + Space: the question's instruction. */
export const isHelp = (press: KeyPress) => press.key === " " && press.ctrlKey;

/**
 * Which of a question's special answers a key is for: 0 the first, - the
 * second (next to 0 on a main keyboard); . too (next to 0 on the numpad,
 * also where its decimal key types a comma). Null: neither.
 */
export function specialIndexOfKey(press: Pick<KeyPress, "key" | "code">): 0 | 1 | null {
  if (press.key === "0" || press.code === "Digit0" || press.code === "Numpad0") return 0;
  if (press.key === "-" || press.key === "." || press.code === "NumpadSubtract" || press.code === "NumpadDecimal")
    return 1;
  return null;
}

/** The special answer a command chooses (Ctrl + 0, Ctrl + -; the leader's 0 and -), else null. */
export function specialOfCommand(press: KeyPress): 0 | 1 | null {
  if (!command(press) || press.altKey || press.shiftKey) return null;
  return specialIndexOfKey(press);
}

/** The special answer a plain key chooses (0, -), else null. */
export function specialOfPlainKey(press: KeyPress): 0 | 1 | null {
  if (command(press) || press.altKey || press.shiftKey) return null;
  return specialIndexOfKey(press);
}

/** The key shown for a special answer: 0, and - (. under a numpad layout, where it sits next to 0). */
export const specialKey = (index: number, numpad = false): string | null =>
  index === 0 ? "0" : index === 1 ? (numpad ? "." : "-") : null;

/** How the command badges show the key after Ctrl or / (they show while one is held or pressed). */
export const COMMAND_BADGES = { continue: "↵", back: "←", forward: "→", help: "␣" } as const;
