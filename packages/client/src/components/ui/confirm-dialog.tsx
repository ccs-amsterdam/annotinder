import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmContext, type Confirm, type ConfirmOptions } from "@/lib/hooks/useConfirm";

/** A question with two answers (or a message with one); closing it (Escape, a click outside) cancels. */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmOptions & { onConfirm: () => void; onCancel: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent showCloseButton={false} className="max-w-md" {...(text ? {} : { "aria-describedby": undefined })}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {text && <DialogDescription className="whitespace-pre-line">{text}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          {cancelLabel !== null && (
            <Button variant="outline" onClick={onCancel}>
              {cancelLabel}
            </Button>
          )}
          <Button variant={destructive ? "destructive" : "default"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Question = { options: ConfirmOptions; resolve: (yes: boolean) => void };

/** Shows the questions of `useConfirm`, one at a time: a new one cancels the open one. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [question, setQuestion] = useState<Question | null>(null);
  const open = useRef<Question | null>(null);
  const show = useCallback((next: Question | null) => {
    open.current = next;
    setQuestion(next);
  }, []);
  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise((resolve) => {
        open.current?.resolve(false);
        show({ options, resolve });
      }),
    [show],
  );
  const answer = (yes: boolean) => {
    question?.resolve(yes);
    show(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {question && (
        <ConfirmDialog {...question.options} onConfirm={() => answer(true)} onCancel={() => answer(false)} />
      )}
    </ConfirmContext.Provider>
  );
}
