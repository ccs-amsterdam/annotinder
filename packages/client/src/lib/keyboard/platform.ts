// The coder's system: the screen names ⌘ on a Mac and Ctrl elsewhere (both work everywhere).

/** Whether the coder is on a Mac (or an iPad with a keyboard). */
export const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** The name of the command key on the coder's system. */
export const COMMAND_KEY = IS_MAC ? "⌘" : "Ctrl";
