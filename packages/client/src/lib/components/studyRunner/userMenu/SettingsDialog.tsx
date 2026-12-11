import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KeyboardSettings } from "./KeyboardSettings";
import { ThemeSettings } from "./ThemeSettings";

/** The coder's settings: light or dark, and the keyboard. */
export function SettingsDialog({
  open,
  onClose,
  onClosed,
}: {
  open: boolean;
  onClose: () => void;
  /** After closing, instead of the dialog's own focus handling. */
  onClosed: (event: Event) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-sm overflow-y-auto" onCloseAutoFocus={onClosed}>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="sr-only">How the study looks, and the keyboard shortcuts.</DialogDescription>
        </DialogHeader>
        <ThemeSettings />
        <KeyboardSettings />
      </DialogContent>
    </Dialog>
  );
}
