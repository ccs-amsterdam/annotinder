// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Distribution, LoopUnits, SetGroupResponse } from "@annotinder/contracts";
import { UnitsEditor } from "./UnitsEditor";
import { OpenUnitsContext } from "../designEditor/openUnits";

afterEach(cleanup);

const set = (name: string, unitIds: number[]) => ({ name, unitIds, ordered: false });
// Units 1-10: 1 everyone codes, 2-3 practice; parts pre (4, 5) and post (6)
const groups: SetGroupResponse[] = [
  { name: "test_set", sets: [set("overlap", [1]), set("practice", [2, 3])] },
  { name: "part_set", sets: [set("pre", [4, 5]), set("post", [6])] },
];

function units(
  settings: LoopUnits,
  {
    mode = "all",
    count = 10,
    withGroups = groups,
  }: { mode?: Distribution["mode"]; count?: number; withGroups?: SetGroupResponse[] } = {},
) {
  const onChange = vi.fn();
  const openUnits = vi.fn();
  render(
    <OpenUnitsContext.Provider value={openUnits}>
      <UnitsEditor
        units={settings}
        groups={withGroups}
        context={{ mode, groupSets: [], unitCount: count }}
        checks={{ checkable: [], checkEndIssues: [], fields: [] }}
        issues={[]}
        onChange={onChange}
      />
    </OpenUnitsContext.Provider>,
  );
  return { onChange, openUnits };
}
const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name: new RegExp(`^${name}`) });

describe("a unit block's units", () => {
  it("without units yet: says so, with the way to the Units page", () => {
    const { openUnits } = units({}, { count: 0 });
    expect(screen.getByText(/No units yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add them on the Units page" }));
    expect(openUnits).toHaveBeenCalled();
  });

  it("lists the kinds there are, each ticked by default; practice goes before", () => {
    units({});
    expect([box("Normal units").checked, box("Units everyone codes").checked, box("Practice units").checked]).toEqual([
      true,
      true,
      true,
    ]);
    // No check units: not listed
    expect(screen.queryByRole("checkbox", { name: /^Check units/ })).toBeNull();
    expect(screen.getByLabelText<HTMLSelectElement>("Where practice units go").value).toBe("before");
    expect(screen.getByLabelText<HTMLSelectElement>("Where units everyone codes go").value).toBe("spread");
  });

  it("unticking a kind leaves it out; a placement other than the default is kept", () => {
    const { onChange } = units({});
    fireEvent.click(box("Normal units"));
    expect(onChange).toHaveBeenLastCalledWith({ coding: false });
    fireEvent.click(box("Practice units"));
    expect(onChange).toHaveBeenLastCalledWith({ practice: "ignore" });
    fireEvent.change(screen.getByLabelText("Where practice units go"), { target: { value: "after" } });
    expect(onChange).toHaveBeenLastCalledWith({ practice: "after" });
  });

  it("a part: one part set, with whose units they are", () => {
    units({ part: "pre" }, { mode: "divided" });
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Part" }).value).toBe("pre");
    expect(
      screen.getByText("Coders get units that still need coders; this block only those of part “pre”."),
    ).toBeTruthy();
  });

  it("the part is off when the units have no parts", () => {
    units({}, { withGroups: [] });
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Part" }).disabled).toBe(true);
    expect(screen.getByText("The units have no parts (part_set).")).toBeTruthy();
  });
});
