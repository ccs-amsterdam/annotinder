import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { DistributionMode, LoopUnits, SetGroupResponse } from "@annotinder/contracts";
import { UnitsEditor } from "./UnitsEditor";
import { TestUnitsEditor } from "./SpecialUnits";
import { testUnitsSummary } from "./helpers";

const set = (name: string, unitIds: number[]) => ({ name, unitIds, ordered: false });
const groups: SetGroupResponse[] = [
  { name: "test_set", sets: [set("overlap", [1]), set("gold", [2, 3])] },
  { name: "part_set", sets: [set("pre", [4]), set("post", [5])] },
];

function render(units: LoopUnits, mode: DistributionMode, withGroups = groups) {
  return renderToStaticMarkup(
    <UnitsEditor
      units={units}
      groups={withGroups}
      context={{ invite: mode === "own" ? { mode: "coders" } : { mode: "crowd" }, mode, condition: null }}
      issues={[]}
      onChange={() => {}}
    />,
  );
}

function renderTests(units: LoopUnits, withGroups = groups) {
  return renderToStaticMarkup(
    <TestUnitsEditor
      units={units}
      groups={withGroups}
      invite={{ mode: "crowd" }}
      checkable={[]}
      screenouts={[]}
      onChange={() => {}}
    />,
  );
}

describe("a loop's Units settings", () => {
  it("which of the coder's units: a part, with whose units they are", () => {
    const html = render({ part: "pre" }, "divided");
    expect(html).toContain('<option value="pre" selected="">pre (1)</option>');
    expect(html).toContain("Units are divided among the coders while they code; this loop only those of part “pre”.");
  });

  it("the test units (none of a type: disabled)", () => {
    const html = renderTests({});
    // No practice units: that setting is disabled
    expect(html).toMatch(/aria-label="Practice units" disabled=""/);
    expect(html).not.toMatch(/aria-label="Gold units" disabled=""/);
    expect(html).toContain("Spread throughout");
  });

  it("sums up the test units in a line (types the units have)", () => {
    expect(testUnitsSummary({}, groups)).toBe("overlap spread · gold spread");
    expect(
      testUnitsSummary(
        {
          gold: "after",
          overlap: "ignore",
          goldCheck: { questions: ["topic"], health: { start: 5, wrong: -1, end: "out" } },
        },
        groups,
      ),
    ).toBe("overlap left out · gold after · checks: topic · health");
    expect(testUnitsSummary({}, [])).toBe("None in the units");
  });

  it("for expert coders: their own units, all of them", () => {
    const html = render({}, "own");
    expect(html).toContain("An expert coder gets the units of their coder set.");
    expect(html).toContain('<option value="" selected="">All units</option>');
  });

  it("without a part set or test units: says so", () => {
    expect(render({}, "all", [])).toContain("The units have no part set (part_set) yet.");
    expect(renderTests({}, [])).toContain("The units have no test units (test_set) yet");
  });
});
