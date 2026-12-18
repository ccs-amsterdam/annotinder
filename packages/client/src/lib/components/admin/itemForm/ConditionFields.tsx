import type { AnyVariableType, CoderBlockItem, DesignIssue, DesignItem, UnitLoopItem } from "@annotinder/contracts";
import { HelpButton } from "../../../help/HelpButton";
import { childrenOf, ELSE, isElse } from "../../../codebook/tree";
import { generateKey } from "../../../design/itemEdit";
import { withBlockCondition } from "../../../design/itemSettings";
import { ConditionEditor } from "../ConditionEditor";
import { issuesAt } from "../issues";

// The condition of a branch (who gets its items) and of a block (who gets the block).

type BranchItem = Extract<DesignItem, { type: "branch" }>;

interface ConditionProps {
  /** Questions the condition may use (contracts `availableQuestions`). */
  questions: { name: string; variable: AnyVariableType }[];
  /** The item is inside a unit loop: its condition may use `$unit`. */
  inLoop: boolean;
  issues: DesignIssue[];
  onChange: (updated: DesignItem) => void;
}

/** A branch's condition: required (a new branch's is empty until set; validation says so). */
export function BranchForm({ item, questions, inLoop, issues, onChange }: ConditionProps & { item: BranchItem }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-border/60 pt-4">
      <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
        Only show these items if…
        <HelpButton topic="conditions" label="Help: conditions" />
      </span>
      <ConditionEditor
        condition={item.condition ?? { script: "" }}
        onChange={(condition) => onChange({ ...item, condition })}
        questions={questions}
        loop={inLoop}
        issues={issuesAt(issues, "condition")}
      />
      <ElseSwitch item={item} onChange={onChange} />
    </div>
  );
}

/**
 * Whether the branch has an else part (items for the coders the
 * condition doesn't hold for): on, the tree shows it, empty, to add items
 * to; off only once it is empty again (its items go first, from the tree).
 */
function ElseSwitch({ item, onChange }: { item: BranchItem; onChange: (item: DesignItem) => void }) {
  const children = (childrenOf(item) ?? []) as DesignItem[];
  const otherwise = children.find(isElse);
  const items = (childrenOf(otherwise) ?? []).length;
  const set = (on: boolean) =>
    onChange({
      ...item,
      children: on
        ? [...children, { type: ELSE, _key: generateKey(), children: [] } as unknown as DesignItem]
        : children.filter((c) => !isElse(c)),
    } as DesignItem);
  return (
    <label className="mt-2 flex flex-col gap-1 text-xs">
      <span className="flex items-center gap-2 font-semibold text-foreground">
        <input
          type="checkbox"
          checked={!!otherwise}
          disabled={items > 0}
          onChange={(e) => set(e.target.checked)}
        />
        Else: items when the condition doesn't hold
      </span>
      <span className="text-[11px] text-muted-foreground">
        {items > 0
          ? "Delete its items in the tree to turn it off."
          : "Adds an else part below this branch's items, to add items to."}
      </span>
    </label>
  );
}

/** A block's condition, "Only for some coders": optional (absent: every coder gets the block). */
export function BlockConditionField({
  item,
  questions,
  inLoop,
  issues,
  onChange,
}: ConditionProps & { item: CoderBlockItem | UnitLoopItem }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-border/60 pt-4">
      <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
        <input
          type="checkbox"
          checked={item.condition !== undefined}
          onChange={(e) => onChange(withBlockCondition(item, e.target.checked))}
        />
        Only for some coders: give coders this block if…
        <HelpButton topic="conditions" label="Help: conditions" />
      </label>
      {item.condition && (
        <ConditionEditor
          condition={item.condition}
          onChange={(condition) => onChange({ ...item, condition } as DesignItem)}
          questions={questions}
          loop={inLoop}
          issues={issuesAt(issues, "condition")}
        />
      )}
    </div>
  );
}
