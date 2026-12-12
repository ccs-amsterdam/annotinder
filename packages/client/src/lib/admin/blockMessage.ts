import { DEFAULT_BLOCK_MESSAGE } from "@annotinder/contracts";

/** The block message to send: left out when it is the default text (or empty). */
export function changedMessage(message: string): string | undefined {
  const text = message.trim();
  return text && text !== DEFAULT_BLOCK_MESSAGE ? text : undefined;
}
