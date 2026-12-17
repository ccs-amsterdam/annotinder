// @vitest-environment happy-dom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listActions, type ListAction } from "./listAction";
import { DragHandle } from "./DragHandle";
import { moveActions, moveItem, useDragMove } from "./moving";
import { RowMenu } from "./RowMenu";
import { useRowMenu } from "./useRowMenu";
import { SelectBox } from "./SelectBox";
import { SelectionBar } from "./SelectionBar";
import { LONG_PRESS_MS } from "./useLongPress";
import { useSelection } from "./useSelection";

// The list standard (docs/client.md, "Lists"): a row's menu, the selection
// and its bar, and moving.

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const NAMES = ["Anna", "Bob", "Carla", "Dirk"];

/** A list of names as the standard has it; `onAction` hears each action with its items. */
function List({
  onAction,
  order = NAMES,
  byClick = false,
}: {
  onAction: (action: string, names: string[]) => void;
  order?: string[];
  /** Selecting by Ctrl- and Shift-clicks on the rows (a list without checkboxes, as the design tree). */
  byClick?: boolean;
}) {
  const selection = useSelection(order, { byClick });
  const remove = (names: string[]): ListAction => ({ label: "Remove…", onSelect: () => onAction("remove", names) });
  return (
    <>
      <SelectionBar
        count={selection.selected.length}
        actions={[remove(selection.selected)]}
        onClear={selection.clear}
      />
      <SelectBox aria-label="Select all" {...selection.allCheckboxProps()} />
      <ul>
        {order.map((name) => (
          <Row key={name} name={name} selection={selection} actions={[remove([name])]} />
        ))}
      </ul>
    </>
  );
}

function Row({
  name,
  selection,
  actions,
}: {
  name: string;
  selection: ReturnType<typeof useSelection>;
  actions: ListAction[];
}) {
  const { rowProps, menu } = useRowMenu({ onLongPress: () => selection.startSelecting(name) });
  return (
    <li {...rowProps} {...selection.rowProps(name)} data-testid={name}>
      <SelectBox aria-label={`Select ${name}`} {...selection.checkboxProps(name)} />
      {name}
      <RowMenu label={`Actions for ${name}`} actions={actions} {...menu} />
    </li>
  );
}

function list({ byClick = false } = {}) {
  const onAction = vi.fn();
  render(<List onAction={onAction} byClick={byClick} />);
  return onAction;
}
const row = (name: string) => screen.getByTestId(name);
const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name: `Select ${name}` });
const checked = () => NAMES.filter((n) => box(n).checked);
const menu = () => screen.getByRole("menu");

describe("a row's menu", () => {
  it("opens from its ⋯ button, and an item acts on that row", () => {
    const onAction = list();
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions for Bob" }), { key: "Enter" });
    fireEvent.click(within(menu()).getByRole("menuitem", { name: "Remove…" }));
    expect(onAction).toHaveBeenCalledWith("remove", ["Bob"]);
  });

  it("opens the same menu on a right-click on the row", () => {
    list();
    fireEvent.contextMenu(row("Carla"));
    expect(within(menu()).getByRole("menuitem", { name: "Remove…" })).toBeTruthy();
  });

  it("opens by keyboard on the focused row: Shift+F10 and the context menu key", () => {
    list();
    fireEvent.keyDown(row("Anna"), { key: "F10", shiftKey: true });
    expect(menu()).toBeTruthy();
    cleanup();
    list();
    fireEvent.keyDown(row("Anna"), { key: "ContextMenu" });
    expect(menu()).toBeTruthy();
  });

  it("ignores F10 without Shift", () => {
    list();
    fireEvent.keyDown(row("Anna"), { key: "F10" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("leaves a right-click, Shift+F10 and a long press in a text field to the field", () => {
    vi.useFakeTimers();
    function WithField() {
      const { rowProps, menu: props } = useRowMenu();
      return (
        <div {...rowProps}>
          <input aria-label="Label" />
          <RowMenu label="Actions" actions={[{ label: "Edit…", onSelect: () => {} }]} {...props} />
        </div>
      );
    }
    render(<WithField />);
    const field = screen.getByRole("textbox", { name: "Label" });
    expect(fireEvent.contextMenu(field)).toBe(true);
    fireEvent.keyDown(field, { key: "F10", shiftKey: true });
    fireEvent.pointerDown(field, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens on a long press where the list has no selection", () => {
    vi.useFakeTimers();
    function One() {
      const { rowProps, menu: props } = useRowMenu();
      return (
        <div {...rowProps} data-testid="one">
          <RowMenu label="Actions" actions={[{ label: "Edit…", onSelect: () => {} }]} {...props} />
        </div>
      );
    }
    render(<One />);
    fireEvent.pointerDown(screen.getByTestId("one"), { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(screen.getByRole("menuitem", { name: "Edit…" })).toBeTruthy();
  });
});

describe("selecting", () => {
  it("a checkbox adds or removes its row; Shift-click on a checkbox selects the range", () => {
    list();
    fireEvent.click(box("Anna"));
    expect(checked()).toEqual(["Anna"]);
    fireEvent.click(box("Carla"), { shiftKey: true });
    expect(checked()).toEqual(["Anna", "Bob", "Carla"]);
    fireEvent.click(box("Bob"));
    expect(checked()).toEqual(["Anna", "Carla"]);
  });

  it("with checkboxes, a click on the row is the row's own: Ctrl, Cmd and Shift select nothing", () => {
    list();
    fireEvent.click(row("Bob"), { ctrlKey: true });
    fireEvent.click(row("Dirk"), { metaKey: true });
    fireEvent.click(row("Carla"), { shiftKey: true });
    expect(checked()).toEqual([]);
  });

  it("without (`byClick`), on the row: Ctrl- or Cmd-click toggles one, Shift-click selects a range, a plain click nothing", () => {
    list({ byClick: true });
    fireEvent.click(row("Bob"));
    expect(checked()).toEqual([]);
    fireEvent.click(row("Bob"), { ctrlKey: true });
    fireEvent.click(row("Dirk"), { metaKey: true });
    expect(checked()).toEqual(["Bob", "Dirk"]);
    fireEvent.click(row("Dirk"), { ctrlKey: true });
    fireEvent.click(row("Anna"), { ctrlKey: true });
    fireEvent.click(row("Carla"), { shiftKey: true });
    expect(checked()).toEqual(["Anna", "Bob", "Carla"]);
  });

  it("a row's own button selects with Shift, Ctrl or Cmd (selectByClick), else does its own", () => {
    const opened: string[] = [];
    function Named() {
      const selection = useSelection(NAMES, { byClick: true });
      return (
        <>
          <SelectionBar count={selection.selected.length} actions={[]} onClear={selection.clear} />
          {NAMES.map((name) => (
            <button key={name} type="button" onClick={(e) => selection.selectByClick(name, e) || opened.push(name)}>
              {name}
            </button>
          ))}
        </>
      );
    }
    render(<Named />);
    fireEvent.click(screen.getByText("Anna"));
    fireEvent.click(screen.getByText("Bob"), { ctrlKey: true });
    fireEvent.click(screen.getByText("Dirk"), { shiftKey: true });
    expect(opened).toEqual(["Anna"]);
    expect(screen.getByText("3 selected")).toBeTruthy();
  });

  it("keeps items of other pages selected (`kept`); the checkbox above is for the page shown", () => {
    function Paged({ page }: { page: string[] }) {
      const selection = useSelection(page, { kept: NAMES });
      return (
        <>
          <SelectionBar count={selection.selected.length} actions={[]} onClear={selection.clear} />
          <SelectBox aria-label="Select all" {...selection.allCheckboxProps()} />
        </>
      );
    }
    const { rerender } = render(<Paged page={["Anna", "Bob"]} />);
    const all = () => screen.getByRole<HTMLInputElement>("checkbox", { name: "Select all" });
    fireEvent.click(all());
    rerender(<Paged page={["Carla", "Dirk"]} />);
    expect(all().checked).toBe(false);
    fireEvent.click(all());
    expect(screen.getByText("4 selected")).toBeTruthy();
    fireEvent.click(all());
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("the checkbox above selects all, or none", () => {
    list();
    const all = screen.getByRole<HTMLInputElement>("checkbox", { name: "Select all" });
    fireEvent.click(box("Bob"));
    expect(all.indeterminate).toBe(true);
    fireEvent.click(all);
    expect(checked()).toEqual(NAMES);
    fireEvent.click(all);
    expect(checked()).toEqual([]);
  });

  it("Escape clears the selection", () => {
    list();
    fireEvent.click(box("Anna"));
    fireEvent.click(box("Bob"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(checked()).toEqual([]);
  });

  it("on a touch screen a long press starts selecting, then a tap adds or removes", () => {
    vi.useFakeTimers();
    list();
    fireEvent.pointerDown(row("Bob"), { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(row("Bob"), { pointerType: "touch" });
    // The click that ends the long press is not a tap
    fireEvent.click(row("Bob"));
    expect(checked()).toEqual(["Bob"]);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(row("Dirk"));
    expect(checked()).toEqual(["Bob", "Dirk"]);
    fireEvent.click(row("Bob"));
    expect(checked()).toEqual(["Dirk"]);
  });

  it("stops selecting by taps once the selected items left the list", () => {
    vi.useFakeTimers();
    const onAction = vi.fn();
    const { rerender } = render(<List onAction={onAction} />);
    fireEvent.pointerDown(row("Bob"), { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    fireEvent.pointerUp(row("Bob"), { pointerType: "touch" });
    fireEvent.click(row("Bob"));
    rerender(<List onAction={onAction} order={["Anna", "Carla", "Dirk"]} />);
    fireEvent.click(row("Dirk"));
    expect(box("Dirk").checked).toBe(false);
  });

  it("a finger that moves scrolls: no long press", () => {
    vi.useFakeTimers();
    list();
    fireEvent.pointerDown(row("Bob"), { pointerType: "touch", clientX: 0, clientY: 0 });
    fireEvent.pointerMove(row("Bob"), { pointerType: "touch", clientX: 0, clientY: 40 });
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(checked()).toEqual([]);
  });
});

describe("the selection bar", () => {
  it("shows while items are selected: how many, and the actions for all of them", () => {
    const onAction = list();
    expect(screen.queryByRole("toolbar")).toBeNull();
    // Its room is kept, so the list doesn't shift when a selection begins
    const room = document.querySelector("[aria-hidden=true].h-8");
    expect(room).toBeTruthy();
    fireEvent.click(box("Anna"));
    fireEvent.click(box("Carla"));
    const bar = within(screen.getByRole("toolbar", { name: "Selected items" }));
    expect(bar.getByText("2 selected")).toBeTruthy();
    fireEvent.click(bar.getByRole("button", { name: "Remove…" }));
    expect(onAction).toHaveBeenCalledWith("remove", ["Anna", "Carla"]);
    fireEvent.click(bar.getByRole("button", { name: "Clear selection" }));
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("leaves out an item that left the list", () => {
    const onAction = vi.fn();
    const { rerender } = render(<List onAction={onAction} />);
    fireEvent.click(box("Anna"));
    fireEvent.click(box("Bob"));
    rerender(<List onAction={onAction} order={["Bob", "Carla"]} />);
    expect(screen.getByText("1 selected")).toBeTruthy();
  });
});

describe("moving", () => {
  it("moves an item to another place", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("Move up and Move down, off at the ends", () => {
    const onMove = vi.fn();
    const [up, down] = moveActions(0, 3, onMove);
    expect(up!.disabled).toBe(true);
    expect(down!.disabled).toBe(false);
    down!.onSelect();
    expect(onMove).toHaveBeenCalledWith(0, 1);
    expect(moveActions(2, 3, onMove)[1]!.disabled).toBe(true);
  });

  it("drags a row by its handle onto another row's place, where it may go", () => {
    function Sortable() {
      const [items, setItems] = useState(["a", "b", "c"]);
      const drag = useDragMove<number>(
        "application/x-test",
        (from, to) => setItems(moveItem(items, from, to)),
        // Nothing goes first
        (_, to) => to > 0,
      );
      return (
        <ul>
          {items.map((item, i) => (
            <li key={item} data-testid={item} {...drag.targetProps(i)}>
              <DragHandle {...drag.handleProps(i)} />
              {item}
            </li>
          ))}
        </ul>
      );
    }
    render(<Sortable />);
    const data = new Map<string, string>();
    const dataTransfer = {
      get types() {
        return [...data.keys()];
      },
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
      setDragImage: () => {},
      effectAllowed: "",
    };
    const order = () => screen.getAllByRole("listitem").map((li) => li.textContent);
    fireEvent.dragStart(screen.getByTestId("a").querySelector("[draggable]")!, { dataTransfer });
    fireEvent.dragOver(screen.getByTestId("c"), { dataTransfer });
    fireEvent.drop(screen.getByTestId("c"), { dataTransfer });
    expect(order()).toEqual(["b", "c", "a"]);
    fireEvent.dragStart(screen.getByTestId("c").querySelector("[draggable]")!, { dataTransfer });
    expect(fireEvent.dragOver(screen.getByTestId("b"), { dataTransfer })).toBe(true);
    fireEvent.drop(screen.getByTestId("b"), { dataTransfer });
    expect(order()).toEqual(["b", "c", "a"]);
  });
});

describe("list actions", () => {
  it("leaves out actions that don't apply", () => {
    const edit = { label: "Edit…", onSelect: () => {} };
    expect(listActions([edit, false, null, undefined])).toEqual([edit]);
  });
});
