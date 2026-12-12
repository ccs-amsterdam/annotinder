import { ArrowLeft, ArrowRight, ArrowUp, Trash2 } from "lucide-react";
import { SWIPE_DIRECTIONS, type Option } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { cn } from "cn";
import { ColorPicker } from "../ColorPicker";
import { DragHandle } from "../../lists/DragHandle";
import { moveActions, type useDragMove } from "../../lists/moving";
import { RowMenu } from "../../lists/RowMenu";
import { SelectBox } from "../../lists/SelectBox";
import { useRowMenu } from "../../lists/useRowMenu";
import type { Selection } from "../../lists/useSelection";

const DIRECTION_ICONS = { left: ArrowLeft, right: ArrowRight, up: ArrowUp };

/** A row of the grid of options (OptionsEditor): its own element, on the grid's columns. */
export const OPTION_ROW = "col-span-full grid grid-cols-subgrid items-center rounded-md";

export interface OptionRowProps<T extends Option> {
  option: T;
  index: number;
  /** How many options there are (the last can't move down). */
  count: number;
  /** A swipe option: its direction instead of its number. */
  swipe?: boolean;
  ordinal: boolean;
  /** The value is the option's place (1..n): it can't be edited. */
  valuesFollowOrder: boolean;
  /** Extra columns, before the menu. */
  extra?: React.ReactNode;
  selection: Selection;
  drag: ReturnType<typeof useDragMove<number>>;
  onLabel: (label: string) => void;
  onPatch: (patch: Partial<T>) => void;
  /** To another place. */
  onMove: (to: number) => void;
  onRemove: () => void;
}

/**
 * One option: its checkbox, drag handle and number (or swipe direction),
 * label, value, colour, and its menu: Move up, Move down, Remove (also by
 * right-click, Shift+F10 and a long press, docs/client.md "Lists").
 */
export function OptionRow<T extends Option>(props: OptionRowProps<T>) {
  const { option, index, selection, drag, onPatch } = props;
  const id = String(index);
  const name = option.label || String(option.value) || `option ${index + 1}`;
  const { rowProps, menu } = useRowMenu({ onLongPress: () => selection.startSelecting(id) });
  const actions = [
    ...moveActions(index, props.count, (_, to) => props.onMove(to)),
    { label: "Remove", icon: Trash2, destructive: true, onSelect: props.onRemove },
  ];
  return (
    <div
      {...rowProps}
      {...selection.rowProps(id)}
      {...drag.targetProps(index)}
      data-option-row={index}
      className={cn(
        OPTION_ROW,
        "focus-visible:outline-2 focus-visible:outline-ring",
        selection.isSelected(id) && "bg-primary/5",
        drag.over === index && "ring-1 ring-primary/50",
        drag.dragging === index && "opacity-50",
      )}
    >
      <SelectBox aria-label={`Select ${name}`} {...selection.checkboxProps(id)} />
      <span className="flex items-center gap-0.5">
        <DragHandle {...drag.handleProps(index)} />
        <span className="flex w-5 justify-center">{props.swipe ? <SwipeDirection index={index} /> : index + 1}</span>
      </span>
      <Input
        placeholder={String(option.value) || "label"}
        value={option.label ?? ""}
        onChange={(e) => props.onLabel(e.target.value)}
        className="h-8 text-xs"
      />
      <ValueInput
        value={option.value}
        ordinal={props.ordinal}
        followsOrder={props.valuesFollowOrder}
        onChange={(value) => onPatch({ value } as Partial<T>)}
      />
      <ColorPicker
        label={`Colour of ${option.label || String(option.value) || "this option"}`}
        value={option.color}
        onChange={(color) => onPatch({ color } as Partial<T>)}
      />
      <span className="flex items-center">
        {props.extra}
        <RowMenu label={`Actions for ${name}`} actions={actions} {...menu} />
      </span>
    </div>
  );
}

/** Where the option at this place is swiped to (1st left, 2nd right, 3rd up). */
function SwipeDirection({ index }: { index: number }) {
  const Direction = DIRECTION_ICONS[SWIPE_DIRECTIONS[index]];
  return <Direction className="size-4 text-foreground" aria-label={`swipe ${SWIPE_DIRECTIONS[index]}`} />;
}

/** The stored value: text for nominal options, a number for ordinal ones (read-only while it follows the order). */
function ValueInput({
  value,
  ordinal,
  followsOrder,
  onChange,
}: {
  value: Option["value"];
  ordinal: boolean;
  followsOrder: boolean;
  onChange: (value: string | number) => void;
}) {
  const typed = (text: string) => (ordinal ? Number(text) : text);
  return (
    <Input
      placeholder="value"
      type={ordinal ? "number" : "text"}
      value={String(value)}
      readOnly={followsOrder}
      tabIndex={followsOrder ? -1 : undefined}
      title={followsOrder ? "Follows the order of the options (check Custom values to set it)" : undefined}
      onChange={(e) => onChange(typed(e.target.value))}
      className={`h-8 font-mono text-xs ${followsOrder ? "bg-muted/40 text-muted-foreground" : ""}`}
    />
  );
}
