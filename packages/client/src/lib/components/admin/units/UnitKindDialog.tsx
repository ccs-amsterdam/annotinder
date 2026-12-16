import { useState } from "react";
import { TEST_SET, type SetGroupResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { usePutSetGroupMutation } from "../../../admin/queries";
import { TEST_LABELS, TEST_SET_INFO } from "../../../admin/setKinds";
import { kindOf, testSetsWithKind } from "../../../admin/testUnits";
import { UNIT_KINDS, type UnitKind } from "../../../design/unitKinds";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { UnitRef } from "./UnitActions";

const KIND_LABELS: Record<UnitKind, string> = { normal: "Normal units", ...TEST_LABELS };

const KIND_INFO: Record<UnitKind, string> = {
  normal: "Coded by the coders per unit. A test unit that becomes a normal unit keeps the coders who coded it.",
  ...TEST_SET_INFO,
};

/**
 * "Kind…" on the Units page: makes units normal units or test units of a
 * type (their value in `test_set`). Test units are for all coders.
 */
export function UnitKindDialog({
  client,
  groups,
  units,
  onClose,
}: {
  client: ResearcherApi;
  groups: SetGroupResponse[];
  units: UnitRef[];
  onClose: () => void;
}) {
  const kinds = new Set(units.map((u) => kindOf(groups, u.id)));
  const [kind, setKind] = useState<UnitKind | null>(kinds.size === 1 ? [...kinds][0]! : null);
  const putGroup = usePutSetGroupMutation(client);
  const save = () =>
    kind &&
    putGroup.mutate(
      {
        group: TEST_SET,
        body: {
          sets: testSetsWithKind(
            groups,
            units.map((u) => u.id),
            kind,
          ),
        },
      },
      { onSuccess: onClose },
    );
  const what = units.length === 1 ? `unit "${units[0]!.externalId}"` : `${units.length} units`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Kind of {what}</DialogTitle>
          <DialogDescription>
            Test units are for all coders, besides their own units (in <span className="font-mono">test_set</span>).
          </DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="sr-only">Kind</legend>
          {UNIT_KINDS.map((k) => (
            <label key={k} className="flex items-start gap-2">
              <input type="radio" name="unit-kind" className="mt-1" checked={kind === k} onChange={() => setKind(k)} />
              <span>
                <span className="font-medium">{KIND_LABELS[k]}</span>
                {k !== "normal" && <span className="ml-1 font-mono text-xs text-muted-foreground">{k}</span>}
                <span className="block text-xs text-muted-foreground">{KIND_INFO[k]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {(kind === "practice" || kind === "check") && (
          <p className="text-xs text-muted-foreground">
            Their right answers: <span className="font-medium">Right answers…</span> in a unit&apos;s menu.
          </p>
        )}
        {putGroup.isError && <p className="text-xs text-destructive">{putGroup.error.message}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={kind === null || putGroup.isPending} onClick={save}>
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
