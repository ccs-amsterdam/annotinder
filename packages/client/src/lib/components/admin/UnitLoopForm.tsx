import {
  loopLayouts,
  type DesignItem,
  type DesignIssue,
  type SetGroupResponse,
  type LoopUnits,
  type UnitLoopItem,
} from "@annotinder/contracts";
import { issuesAt } from "./issues";
import { type LoopUnitsContext } from "../../design/assignment";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { checkableQuestions } from "./unitLoop/helpers";
import { FoldedSection, Section } from "./unitLoop/Section";
import { UnitsEditor } from "./unitLoop/UnitsEditor";
import { withLoopUnits } from "../../design/itemSettings";
import { selectClass } from "@/components/ui/select-class";

/**
 * Edits a unit block (`unit_loop`): which units coders get (contracts
 * unitLoop.ts: the loop's `units` settings), by kind with their checks,
 * and the order. How units are shown is up to the layout items in it.
 */
export function UnitLoopForm({
  loop,
  client,
  groups,
  validationIssues,
  unitsContext = { mode: "all", groupSets: [] },
  unitFields = [],
  onChange,
}: {
  loop: UnitLoopItem;
  /** The units' fields (where right answers can be). */
  unitFields?: string[];
  /** The study and the rest of the design as the units settings need them. */
  unitsContext?: LoopUnitsContext;
  /** For writing right answers (absent: not offered). */
  client?: ResearcherApi;
  /** The study's set groups. */
  groups: SetGroupResponse[];
  validationIssues: DesignIssue[];
  onChange: (loop: UnitLoopItem) => void;
}) {
  const setUnits = (units: LoopUnits) => onChange(withLoopUnits(loop, units));
  const units = loop.units ?? {};
  const unitsIssues = issuesAt(validationIssues, "units");
  const checks = {
    checkable: checkableQuestions(loop.children as DesignItem[]),
    fields: unitFields,
    // Right answers are given with the units as the block's first layout shows them
    answerKey: client ? { client, layout: loopLayouts(loop.children)[0] ?? { template: "" } } : undefined,
    checkEndIssues: issuesAt(issuesAt(unitsIssues, "checkAnswers"), "health"),
  };
  const order = loop.order ?? "sequential";
  return (
    <div className="flex flex-col gap-4">
      {/* The loop's id: how results, exports and the API refer to it. Not a name: it can't be changed */}
      <p
        className="text-xs text-muted-foreground"
        title="Identifies this unit block in results, exports and the API, in every version of the design. It can't be changed."
      >
        Id: <span className="font-mono">{loop.id}</span>
      </p>
      <Section title="Units" topic="unit-distribution">
        <UnitsEditor
          units={units}
          groups={groups}
          context={unitsContext}
          checks={checks}
          client={client}
          issues={unitsIssues}
          onChange={setUnits}
        />
      </Section>

      <FoldedSection
        title="Order"
        topic="unit-distribution#order"
        summary={order === "random" ? "Random" : "In set order"}
        issues={issuesAt(validationIssues, "order")}
      >
        <select
          aria-label="Order"
          className={`${selectClass} w-fit`}
          value={order}
          onChange={(e) => onChange({ ...loop, order: e.target.value as UnitLoopItem["order"] })}
        >
          <option value="sequential">In set order</option>
          <option value="random">Random (each coder their own order)</option>
        </select>
      </FoldedSection>
    </div>
  );
}
