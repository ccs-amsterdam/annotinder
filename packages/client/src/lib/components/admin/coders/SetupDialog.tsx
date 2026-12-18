import { useState, type ReactNode } from "react";
import { DistributionSchema, type Divide } from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import { useUnitsQuery } from "../../../admin/queries";
import { DivideEditor } from "./DivideEditor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * The Coders page's setup dialog (a team's `TeamSetupDialog`, a crowd's
 * `CrowdSetupDialog`): its questions, and Save once each is answered
 * (`ready`). Saving closes it; an error stays in it.
 */
export function SetupDialog({
  ready,
  onSave,
  onClose,
  children,
}: {
  ready: boolean;
  onSave: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave();
      onClose();
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Set up the coders</DialogTitle>
          <DialogDescription>
            Choose these once; you can change them later. Coders get the setup when you deploy.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5 text-sm">{children}</div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ready || saving} onClick={() => void save()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A question of the dialog: its radio buttons (RadioQuestion's), and what the answer needs below them. */
export function SetupQuestion({ children, more }: { children: ReactNode; more?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {children}
      {more && <div className="pl-6">{more}</div>}
    </section>
  );
}

/** Divided units' numbers (`DivideEditor`), with what is wrong with them. */
export function DividedNumbers({
  client,
  divide,
  onChange,
}: {
  client: ResearcherApi;
  divide: Divide;
  onChange: (divide: Divide) => void;
}) {
  const units = useUnitsQuery(client).data?.length;
  const parsed = DistributionSchema.safeParse({ mode: "divided", divide });
  const problems = parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.message))];
  return (
    <div className="flex flex-col gap-2">
      <DivideEditor divide={divide} units={units} onChange={onChange} />
      {problems.map((p) => (
        <p key={p} className="text-xs text-destructive">
          {p}
        </p>
      ))}
    </div>
  );
}
