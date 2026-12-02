import { createContext, useContext, type ReactNode } from "react";

/** A question for the user, shown in the app's own dialog (`ConfirmProvider`). */
export interface ConfirmOptions {
  title: string;
  text?: ReactNode;
  confirmLabel: string;
  /** "Cancel" by default; null: none (a message to acknowledge, instead of the browser's `alert()`). */
  cancelLabel?: string | null;
  /** Deletes or takes something away: a destructive button. */
  destructive?: boolean;
}

/** Asks; true when confirmed. */
export type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const noProvider: Confirm = () => Promise.reject(new Error("Asking needs a ConfirmProvider"));

export const ConfirmContext = createContext<Confirm>(noProvider);

/** Asks in the app's dialog instead of the browser's `confirm()`: `if (!(await confirm({ ... }))) return;` */
export function useConfirm(): Confirm {
  return useContext(ConfirmContext);
}
