import { TEST_SET, type UnitField, type UnitResponse } from "@annotinder/contracts";
import { FlaskConical, Lock, Tags } from "lucide-react";
import { cn } from "cn";
import { columnInfo, setColumnLabel } from "../../../admin/setKinds";
import { unitFieldText } from "../../../admin/unitsTable";
import type { ListAction } from "../../lists/listAction";
import { RowMenu } from "../../lists/RowMenu";
import { SelectBox } from "../../lists/SelectBox";
import { useRowMenu } from "../../lists/useRowMenu";
import type { Selection } from "../../lists/useSelection";

/** Role columns stand apart from the data columns: a faint tint. */
const ROLE_CELL = "w-px whitespace-nowrap bg-primary/[0.04] dark:bg-primary/[0.08]";

/**
 * A page of units: a column per role column and per field. A list as
 * docs/client.md, "Lists", describes: a checkbox per row (`selection`),
 * each row's menu (`actions`); a click on a unit's id shows it.
 */
export function UnitTable({
  units,
  fields,
  groups,
  cells,
  isPractice,
  selection,
  actions,
  onShow,
  loading,
}: {
  units: UnitResponse[];
  fields: UnitField[];
  /** The role columns: a column each. */
  groups: string[];
  /** group -> unit id -> the unit's sets in it (a cell as in a CSV). */
  cells: Map<string, Map<number, string>>;
  /** Practice units get a faint tint. */
  isPractice: (unitId: number) => boolean;
  selection: Selection;
  actions: (unit: UnitResponse) => ListAction[];
  onShow: (unit: UnitResponse) => void;
  loading: boolean;
}) {
  if (loading) return <p className="text-sm text-muted-foreground">Loading units...</p>;
  if (units.length === 0) return null;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
            <th className="w-8 p-2">
              <SelectBox aria-label="Select all units on this page" {...selection.allCheckboxProps()} />
            </th>
            <th className="p-2 font-medium">id</th>
            {groups.map((g) => (
              <th key={g} className={cn("p-2 font-medium", ROLE_CELL)} title={`${g}: ${columnInfo(g)}`}>
                <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 whitespace-nowrap text-primary">
                  {g === TEST_SET ? <FlaskConical className="h-3 w-3" /> : <Tags className="h-3 w-3" />}
                  {setColumnLabel(g)}
                </span>
              </th>
            ))}
            {fields.map((f) => (
              <th key={f.name} className={`p-2 font-medium ${f.type === "text" ? "" : "text-right"}`}>
                {f.name}
              </th>
            ))}
            <th className="p-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => (
            <UnitRow
              key={unit.id}
              unit={unit}
              fields={fields}
              groups={groups}
              cells={cells}
              practice={isPractice(unit.id)}
              selection={selection}
              actions={actions}
              onShow={onShow}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A unit's row: its checkbox, id, role cells and fields, and its menu (also by right-click, keyboard and long press). */
function UnitRow({
  unit,
  fields,
  groups,
  cells,
  practice,
  selection,
  actions,
  onShow,
}: {
  unit: UnitResponse;
  fields: UnitField[];
  groups: string[];
  cells: Map<string, Map<number, string>>;
  practice: boolean;
  selection: Selection;
  actions: (unit: UnitResponse) => ListAction[];
  onShow: (unit: UnitResponse) => void;
}) {
  const id = String(unit.id);
  const { rowProps, menu } = useRowMenu({ onLongPress: () => selection.startSelecting(id) });
  return (
    <tr
      {...rowProps}
      {...selection.rowProps(id)}
      className={cn(
        "border-b align-top last:border-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        practice && "bg-leaf/10",
        selection.isSelected(id) && "bg-primary/5",
      )}
    >
      <td className="p-2">
        <SelectBox aria-label={`Select ${unit.externalId}`} {...selection.checkboxProps(id)} />
      </td>
      <td className="p-2 font-mono text-xs">
        <button
          type="button"
          className="cursor-pointer text-left underline-offset-2 hover:underline"
          title="Show this unit"
          onClick={(e) => selection.selectByClick(id, e) || onShow(unit)}
        >
          {unit.externalId}
        </button>
      </td>
      {groups.map((g) => (
        <td key={g} className={cn("p-2 font-mono text-[11px] text-muted-foreground", ROLE_CELL)}>
          {cells.get(g)?.get(unit.id) ?? ""}
        </td>
      ))}
      {fields.map((f) => (
        <FieldCell key={f.name} field={f} value={unit.data[f.name]} />
      ))}
      <td className="p-2 text-right whitespace-nowrap">
        <span className="inline-flex items-center gap-1">
          {unit.coded && (
            <span title="Coded: removing it keeps its answers; replacing it (by uploading it again) keeps what coders saw">
              <Lock className="h-3.5 w-3.5 text-muted-foreground" />
            </span>
          )}
          <RowMenu label={`Actions for ${unit.externalId}`} actions={actions(unit)} {...menu} />
        </span>
      </td>
    </tr>
  );
}

function FieldCell({ field, value }: { field: UnitField; value: UnitResponse["data"][string] | undefined }) {
  const text = unitFieldText(value);
  if (text === "") return <td className="p-2 text-muted-foreground">–</td>;
  // A list: its labels
  if (Array.isArray(value)) return <td className="max-w-sm p-2">{text}</td>;
  if (field.type !== "text") return <td className="p-2 text-right tabular-nums">{text}</td>;
  return (
    <td className="max-w-sm p-2" title={text.length > 120 ? text : undefined}>
      <span className="line-clamp-2">{text}</span>
    </td>
  );
}
