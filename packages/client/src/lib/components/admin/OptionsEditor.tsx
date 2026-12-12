import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import type { Option, OptionsFrom, SpecialAnswer } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { useDeployedOptionValues } from "../../design/deployedValues";
import { NumericCodesHelp } from "./optionsEditor/NumericCodesHelp";
import { AddSpecialButton } from "./specialAnswers/AddSpecialButton";
import { SpecialAnswerRows } from "./specialAnswers/SpecialAnswerRows";
import { OptionRow } from "./optionsEditor/OptionRow";
import { OptionsFromRow, OptionsFromSelect, type OptionSource } from "./optionsEditor/OptionsFromRow";
import { isRising, isSequence, labelPatch, newOptionValue, renumber } from "./optionsEditor/optionValues";
import { useSwapAnimation } from "./optionsEditor/useSwapAnimation";
import { moveItem, useDragMove } from "../lists/moving";
import { SelectBox } from "../lists/SelectBox";
import { SelectionBar } from "../lists/SelectionBar";
import { useSelection } from "../lists/useSelection";

export type { OptionSource };

export interface OptionsEditorProps<T extends Option> {
  options: T[];
  /** With options from data, `from` is where they are after the change (a removed option before them moves them up). */
  onChange: (options: T[], from?: OptionsFrom) => void;
  /** Ordinal: numeric values rising in option order. Default nominal: string values derived from the labels. */
  level?: "nominal" | "ordinal";
  max?: number;
  /** Swipe options: shows the direction of each (1st left, 2nd right, 3rd up). */
  swipe?: boolean;
  /** Extra columns per option, e.g. the weight of a random condition's option. */
  extra?: (option: T, update: (patch: Partial<T>) => void) => React.ReactNode;
  /** Options from data (category questions): one fixed row among the options, where they go. */
  from?: OptionsFrom;
  /** What options from data can come from. */
  sources?: OptionSource[];
  onFrom?: (from: OptionsFrom | undefined) => void;
  /** The question's special answers: shown under the options, with a button to add one. */
  specials?: SpecialAnswer[];
  onSpecials?: (specials: SpecialAnswer[] | undefined) => void;
  /** Special answers' codes are text (nominal questions). */
  specialsText?: boolean;
}

/**
 * The options of a question (docs/client.md §7): a label the coder sees and
 * the value that is stored. For nominal questions the value follows the
 * label (`Human interest` -> `human_interest`) until it is edited by hand,
 * or once it is in the deployed design (coders may have given it).
 * Ordinal values are 1..n in option order, renumbered when options are
 * added, removed or moved; with "Custom values" they are set by hand (any
 * numbers rising in order). Custom isn't stored: options that aren't 1..n
 * open as custom.
 *
 * A list as docs/client.md, "Lists", describes: each option's menu (Move
 * up, Move down, Remove), its drag handle, and removing the selected
 * options. Options have no ids: the selection is by place, and clears when
 * options move or go.
 */
export function OptionsEditor<T extends Option>({
  options,
  onChange,
  level = "nominal",
  max,
  swipe,
  extra,
  from,
  sources = [],
  onFrom,
  specials = [],
  onSpecials,
  specialsText,
}: OptionsEditorProps<T>) {
  const ordinal = level === "ordinal";
  const [custom, setCustom] = useState(() => ordinal && !isSequence(options));
  const deployed = useDeployedOptionValues();
  const valuesFollowOrder = ordinal && !custom;
  const { grid, swapped } = useSwapAnimation(options);
  // The options from data row: before option `fromAt` (none: after the last)
  const fromAt = from ? Math.min(from.at ?? options.length, options.length) : -1;
  const ids = useMemo(() => options.map((_, i) => String(i)), [options]);
  const selection = useSelection(ids);

  /** Changes to the list of options: renumbered while values follow the order. */
  const commit = (next: T[], nextFrom?: OptionsFrom) => onChange(valuesFollowOrder ? renumber(next) : next, nextFrom);
  const update = (index: number, patch: Partial<T>) =>
    onChange(options.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  const setLabel = (index: number, label: string) => {
    const option = options[index];
    const followLabel = !ordinal && !deployed.has(String(option.value));
    update(index, labelPatch(option, label, followLabel) as Partial<T>);
  };
  const move = (index: number, to: number) => {
    if (Math.abs(to - index) === 1) swapped(to, index);
    selection.clear();
    commit(moveItem(options, index, to));
  };
  const drag = useDragMove<number>("application/x-annotinder-option", move);
  /** The options at these places go; the options from data stay between the same options. */
  const remove = (indexes: number[]) => {
    const next = options.filter((_, i) => !indexes.includes(i));
    const before = indexes.filter((i) => i < fromAt).length;
    selection.clear();
    commit(next, from && placeFrom(from, fromAt - before, next.length));
  };
  const add = () => commit([...options, { value: newOptionValue(options, ordinal) } as T]);
  const setCustomValues = (on: boolean) => {
    setCustom(on);
    // Back to values that follow the order.
    if (!on) onChange(renumber(options));
  };

  const fromRow = from && (
    <OptionsFromRow
      from={from}
      at={fromAt}
      count={options.length}
      onPlace={(at) => onFrom?.(placeFrom(from, at, options.length))}
      onRemove={() => onFrom?.(undefined)}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium">Options</label>
        {ordinal ? <CustomValuesToggle checked={custom} onChange={setCustomValues} /> : <NumericCodesHelp />}
      </div>
      <SelectionBar
        count={selection.selected.length}
        actions={[
          { label: "Remove", icon: Trash2, destructive: true, onSelect: () => remove(selection.selected.map(Number)) },
        ]}
        onClear={selection.clear}
      />
      <div
        ref={grid}
        className="grid grid-cols-[auto_auto_1fr_8rem_auto_auto] items-center gap-1.5 text-[11px] text-muted-foreground"
      >
        <ColumnHeaders
          all={options.length > 1 && <SelectBox aria-label="Select all options" {...selection.allCheckboxProps()} />}
        />
        {options.map((option, i) => (
          <div key={i} className="contents">
            {i === fromAt && fromRow}
            <OptionRow
              option={option}
              index={i}
              count={options.length}
              swipe={swipe}
              ordinal={ordinal}
              valuesFollowOrder={valuesFollowOrder}
              extra={extra?.(option, (patch) => update(i, patch))}
              selection={selection}
              drag={drag}
              onLabel={(label) => setLabel(i, label)}
              onPatch={(patch) => update(i, patch)}
              onMove={(to) => move(i, to)}
              onRemove={() => remove([i])}
            />
          </div>
        ))}
        {fromAt === options.length && fromRow}
        {onSpecials && <SpecialAnswerRows specials={specials} onChange={onSpecials} text={specialsText} />}
      </div>
      {ordinal && !isRising(options) && (
        <p className="text-[11px] text-destructive">Ordinal values must rise in the order of the options.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {(!max || options.length < max) && (
          <Button type="button" variant="outline" size="sm" onClick={add}>
            + Add option
          </Button>
        )}
        {onFrom && !from && sources.length > 0 && (
          <OptionsFromSelect sources={sources} onPick={(source) => onFrom({ from: source })} />
        )}
        {onSpecials && <AddSpecialButton specials={specials} onChange={onSpecials} />}
      </div>
    </div>
  );
}

/** Options from data before option `at`; after the last (`count`) is the default, so no place is stored. */
function placeFrom(from: OptionsFrom, at: number, count: number): OptionsFrom {
  return at >= count ? { from: from.from } : { ...from, at };
}

function ColumnHeaders({ all }: { all: React.ReactNode }) {
  return (
    <>
      <span className="flex">{all}</span>
      <span />
      <span>Label (shown)</span>
      <span>Value (stored)</span>
      <span>Color</span>
      <span />
    </>
  );
}

/** Ordinal options: set the values by hand instead of 1..n. */
function CustomValuesToggle({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-xs">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      Custom values
    </label>
  );
}
