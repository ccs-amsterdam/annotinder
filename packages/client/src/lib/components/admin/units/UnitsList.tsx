import { useState } from "react";
import type { SetGroupResponse, UnitField, UnitResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDeleteUnitsMutation, useStudyKind } from "../../../admin/queries";
import { useConfirm } from "../../../hooks/useConfirm";
import { SelectionBar } from "../../lists/SelectionBar";
import type { UnitSelection } from "./useUnitSelection";
import { ResetAnswersDialog, type ResetScope } from "../ResetAnswersDialog";
import { PutInSet } from "./PutInSet";
import type { ShownSet } from "./SetsBar";
import { selectedUnitActions, unitActions, type UnitHandlers, type UnitRef } from "./UnitActions";
import { UnitDialog } from "./UnitDialog";
import { UnitKindDialog } from "./UnitKindDialog";
import { UnitAnswersDialog } from "./UnitAnswersDialog";
import type { AnswerKind } from "./AnswerKeyDialog";
import { kindOf } from "../../../admin/testUnits";
import { UnitTable } from "./UnitTable";
import { useSetChange } from "./useSetChange";

const codedText = (coded: number) => (coded === 1 ? "1 coded unit stays" : `${coded} coded units stay`);
const unitsText = (units: UnitRef[]) =>
  units.length === 1 ? `unit "${units[0].externalId}"` : `${units.length} units`;

/**
 * The units table, a list as docs/client.md, "Lists", describes: each
 * unit's menu, and the selected units' actions in the bar above it (also
 * putting them in a set). The selection holds units of other pages too.
 */
export function UnitsList({
  client,
  units,
  allUnits,
  fields,
  groups,
  cells,
  current,
  loading,
  selection,
}: {
  client: ResearcherApi;
  /** The page shown. */
  units: UnitResponse[];
  /** All the study's units. */
  allUnits: UnitRef[];
  fields: UnitField[];
  groups: SetGroupResponse[];
  cells: Map<string, Map<number, string>>;
  /** The set shown, if any. */
  current: ShownSet | null;
  loading: boolean;
  /** The selected units (`useUnitSelection`): the page keeps them, for its dialogs. */
  selection: UnitSelection;
}) {
  const selected = allUnits.filter((u) => selection.isSelected(String(u.id)));
  const ids = selected.map((u) => u.id);
  const [shown, setShown] = useState<number | null>(null);
  const [resetting, setResetting] = useState<ResetScope | null>(null);
  const [kindOfUnits, setKindOfUnits] = useState<UnitRef[] | null>(null);
  const [answers, setAnswers] = useState<{ unit: UnitRef; kind: AnswerKind } | null>(null);
  const change = useSetChange(client, groups);
  const crowd = useStudyKind(client) === "crowd";
  const remove = useDeleteUnitsMutation(client);
  const confirm = useConfirm();

  const on: UnitHandlers = {
    onShow: (unit) => setShown(unit.id),
    onKind: setKindOfUnits,
    onAnswers: (unit, kind) => setAnswers({ unit, kind }),
    onRemoveFromSet: (set, chosen) =>
      change.removeFrom(
        set,
        chosen.map((u) => u.id),
        // They leave the units shown
        selection.clear,
      ),
    onReset: (chosen) => setResetting({ unitIds: chosen.map((u) => u.id), label: unitsText(chosen) }),
    onDelete: async (chosen, coded) => {
      const ask = {
        title: `Delete ${unitsText(chosen)}?`,
        text: coded > 0 ? `${codedText(coded)}: coded units can't be deleted.` : undefined,
        confirmLabel: "Delete",
        destructive: true,
      };
      if (await confirm(ask)) remove.mutate(chosen.map((u) => u.id));
    },
  };
  const error = change.error ?? remove.error;

  return (
    <>
      <SelectionBar count={ids.length} actions={selectedUnitActions(selected, current, on)} onClear={selection.clear}>
        <PutInSet ids={ids} groups={groups} current={current} change={change} crowd={crowd} />
      </SelectionBar>
      {error && <p className="text-sm text-destructive">{error.message}</p>}
      <UnitTable
        units={units}
        fields={fields}
        groups={groups.map((g) => g.name)}
        cells={cells}
        isPractice={(id) => kindOf(groups, id) === "practice"}
        selection={selection}
        actions={(unit) => unitActions(unit, kindOf(groups, unit.id), current, on)}
        onShow={on.onShow}
        loading={loading}
      />
      <UnitDialog client={client} id={shown} fields={fields} onClose={() => setShown(null)} />
      <ResetAnswersDialog client={client} scope={resetting} onClose={() => setResetting(null)} />
      {kindOfUnits && (
        <UnitKindDialog client={client} groups={groups} units={kindOfUnits} onClose={() => setKindOfUnits(null)} />
      )}
      {answers && (
        <UnitAnswersDialog
          client={client}
          kind={answers.kind}
          unitId={answers.unit.id}
          onClose={() => setAnswers(null)}
        />
      )}
    </>
  );
}
