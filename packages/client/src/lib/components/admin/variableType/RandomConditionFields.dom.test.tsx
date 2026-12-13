// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AnyVariableType, SetGroupResponse, UrlParam } from "@annotinder/contracts";
import { RandomConditionFields } from "./RandomConditionFields";

afterEach(cleanup);

type Experiment = Extract<AnyVariableType, { type: "experiment" }>;

const drawn: Experiment = { type: "experiment", draw: "random", options: [{ value: "a" }, { value: "b" }] };
const urlParams: UrlParam[] = [
  { name: "arm", values: [{ value: "treatment" }, { value: "control" }] },
  { name: "source" },
];

/** The experiment's form; what it changes the variable to. */
function form(variable: Experiment, params: UrlParam[] = urlParams) {
  const onChange = vi.fn();
  render(
    <RandomConditionFields
      variable={variable}
      stratifyChoices={[]}
      experiment={{ groups: [], urlParams: params }}
      onChange={onChange}
    />,
  );
  return onChange;
}
const box = () => screen.getByRole<HTMLInputElement>("checkbox", { name: /A URL parameter can set the condition/ });

describe("an experiment's form", () => {
  it("draws at random or balanced: a URL parameter is no way of drawing", () => {
    const onChange = form(drawn);
    const assigned = screen.getByRole<HTMLSelectElement>("combobox", { name: "Assigned" });
    expect([...assigned.options].map((o) => o.value)).toEqual(["random", "balanced"]);
    fireEvent.change(assigned, { target: { value: "balanced" } });
    expect(onChange).toHaveBeenCalledWith({ ...drawn, draw: "balanced" });
  });

  it("a URL parameter can set the condition: its values become the conditions", () => {
    const onChange = form(drawn);
    expect(box().checked).toBe(false);
    expect(screen.queryByLabelText("URL parameter")).toBeNull();
    fireEvent.click(box());
    expect(onChange).toHaveBeenCalledWith({
      ...drawn,
      param: "arm",
      options: [{ value: "treatment" }, { value: "control" }],
    });
  });

  it("with a parameter: says coders without a value are drawn, and offers the parameters that list values", () => {
    const onChange = form({ ...drawn, draw: "balanced", param: "arm" });
    expect(box().checked).toBe(true);
    expect(
      screen.getByText("A link that carries it decides the condition. Coders without a value are drawn."),
    ).toBeTruthy();
    const options = [...screen.getByLabelText<HTMLSelectElement>("URL parameter").options].map((o) => o.value);
    expect(options).toEqual(["arm"]);
    fireEvent.click(box());
    expect(onChange).toHaveBeenCalledWith({ ...drawn, draw: "balanced" });
  });

  it("without a parameter that lists values, says where to add one", () => {
    form({ ...drawn, param: "" }, [{ name: "source" }]);
    expect(screen.getByText(/Add a URL parameter with a list of values/)).toBeTruthy();
  });
});

const conditionSets: SetGroupResponse[] = [
  {
    name: "condition_set",
    sets: ["control", "treatment", "other"].map((name) => ({ name, unitIds: [], ordered: false })),
  },
];

/** The form with the units' condition sets, `takenSets` linked by other Random groups. */
function linked(variable: Experiment, takenSets: string[] = []) {
  const onChange = vi.fn();
  render(
    <RandomConditionFields
      variable={variable}
      stratifyChoices={[]}
      experiment={{ groups: conditionSets, urlParams: [], takenSets }}
      onChange={onChange}
    />,
  );
  return onChange;
}
const unitsOf = (n: number) => screen.getByRole<HTMLSelectElement>("combobox", { name: `Units of condition ${n}` });

describe("Random groups and condition sets", () => {
  it("each group can get a condition set's units; sets linked elsewhere are not offered", () => {
    const onChange = linked({ ...drawn, options: [{ value: "a", units: "control" }, { value: "b" }] }, ["other"]);
    expect(unitsOf(1).value).toBe("control");
    // Not the one group a has, nor the one other Random groups link
    expect([...unitsOf(2).options].map((o) => o.textContent)).toEqual(["No units of its own", "units: treatment"]);
    fireEvent.change(unitsOf(2), { target: { value: "treatment" } });
    expect(onChange).toHaveBeenCalledWith({
      ...drawn,
      options: [
        { value: "a", units: "control" },
        { value: "b", units: "treatment" },
      ],
    });
    expect(screen.getByText(/and the units without a condition set/)).toBeTruthy();
  });

  it("adds groups from the condition sets that are free", () => {
    const onChange = linked({ ...drawn, options: [{ value: "control" }] }, ["other"]);
    fireEvent.click(screen.getByRole("button", { name: "Add groups from the condition sets" }));
    expect(onChange).toHaveBeenCalledWith({
      ...drawn,
      options: [
        { value: "control", units: "control" },
        { value: "treatment", units: "treatment" },
      ],
    });
  });

  it("without condition sets: no links", () => {
    form(drawn);
    expect(screen.queryByRole("combobox", { name: "Units of condition 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add groups from the condition sets" })).toBeNull();
  });
});
