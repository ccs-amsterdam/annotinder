import type { ResearcherApi } from "../../api/httpResearcherApi";
import type {
  AnyVariableType,
  DesignItem,
  SetGroupResponse,
  DesignIssue,
  StudyKind,
  UnitFieldType,
  UrlParam,
} from "@annotinder/contracts";
import { UnitLoopForm } from "./UnitLoopForm";
import { LayoutForm } from "./unitLoop/LayoutForm";
import { SessionItemForm } from "./SessionItemForm";
import { EditedQuestionContext } from "../../design/deployedValues";
import type { LoopUnitsContext } from "../../design/assignment";
import { EndItemFields } from "./itemForm/EndItemFields";
import { BranchForm, BlockConditionField } from "./itemForm/ConditionFields";
import { ExperimentForm } from "./itemForm/ExperimentForm";
import { LabelField, NameField } from "./itemForm/NameFields";
import { QuestionForm } from "./itemForm/QuestionForm";
import { StopItemFields } from "./itemForm/StopItemFields";
import { flattenTree } from "../../codebook/tree";

interface ItemFormProps {
  item: DesignItem;
  /** For the forms that ask the server (the Study entry's, a loop's right answers); absent: read only. */
  client?: ResearcherApi;
  /** The units' set columns (coder_set, part_set, test_set, group sets). */
  groups: SetGroupResponse[];
  /** The `$session` names (declared and built-in). */
  sessionValueNames?: string[];
  /** Questions references may use at this item (contracts `availableQuestions`): for conditions and balancing. */
  availableQuestions?: { name: string; variable: AnyVariableType }[];
  /** The item is inside a unit loop: loop answer types, an instruction and focus; conditions may use `$unit`. */
  inLoop?: boolean;
  /** In a loop: its items (as saved), for a layout's questions. */
  loopItems?: DesignItem[];
  /** The study's unit fields (completions in a layout's template). */
  unitFields?: string[];
  /** Their types (a layout shows image, audio and video fields as such). */
  unitFieldTypes?: Partial<Record<string, UnitFieldType>>;
  /** The unit fields of type list (a question can take its options from one). */
  listFields?: string[];
  /** For a question in a loop: what the layouts before it show ("Show field"), and what span questions can select in. */
  loopNames?: { shown: string[]; selectable: string[] };
  readOnly?: boolean;
  validationIssues?: DesignIssue[];
  /** For a unit loop: how coders get units, what selects a session's units, the loops before it. */
  unitsContext?: LoopUnitsContext;
  /** The Study entry's URL parameters (an experiment can take its condition from one). */
  urlParams?: UrlParam[];
  /** A team or a crowd (only a crowd's URL parameters can be coder details); undefined until read. */
  studyKind?: StudyKind;
  onChange: (updated: DesignItem) => void;
}

/**
 * The form of the item selected in the design editor's tree: its name (or
 * label), and what its type needs: a question's answer type, a unit
 * block's units, a layout, a branch's or block's condition, an end, a stop
 * item's rules, or the Study entry.
 */
export function ItemForm(props: ItemFormProps) {
  const { item } = props;
  return (
    // Which question this is: its options' deployed values don't follow label edits (OptionsEditor)
    <EditedQuestionContext.Provider value={"name" in item ? item.name : null}>
      <div className="flex flex-col gap-4">
        <ItemFields {...props} />
      </div>
    </EditedQuestionContext.Provider>
  );
}

/** The fields of the item's type. */
function ItemFields({
  item,
  client,
  groups,
  sessionValueNames = [],
  availableQuestions = [],
  inLoop = false,
  loopItems = [],
  unitFields = [],
  unitFieldTypes,
  listFields = [],
  loopNames,
  readOnly = false,
  validationIssues = [],
  unitsContext,
  urlParams = [],
  studyKind,
  onChange,
}: ItemFormProps) {
  const nameError = validationIssues.find((i) => i.path.includes("name"))?.message ?? null;
  // What a random condition's balanced draw can balance within
  const stratifyChoices = [...availableQuestions.map((q) => q.name), ...sessionValueNames.map((n) => `session.${n}`)];
  const condition = { questions: availableQuestions, inLoop, issues: validationIssues, onChange };

  switch (item.type) {
    case "session":
      return (
        <SessionItemForm item={item} issues={validationIssues} crowd={studyKind === "crowd"} onChange={onChange} />
      );
    case "question":
      return (
        <>
          <NameField item={item} error={nameError} onChange={onChange} />
          <QuestionForm
            item={item}
            loop={inLoop ? { names: loopNames, listFields } : undefined}
            availableQuestions={availableQuestions}
            stratifyChoices={stratifyChoices}
            issues={validationIssues}
            onChange={onChange}
          />
        </>
      );
    case "experiment":
      return (
        <>
          <NameField item={item} error={nameError} onChange={onChange} />
          <ExperimentForm
            item={item}
            stratifyChoices={stratifyChoices}
            experiment={{ urlParams, perUnit: inLoop }}
            issues={validationIssues}
            onChange={onChange}
          />
        </>
      );
    case "end":
      return (
        <>
          <NameField item={item} error={nameError} onChange={onChange} />
          <EndItemFields item={item} onChange={onChange} issues={validationIssues} />
        </>
      );
    case "stop": {
      // The unit block's questions above it: those references may use that are in the block
      const inBlock = new Set(flattenTree(loopItems).flatMap((i) => (i.type === "question" ? [i.name] : [])));
      const questions = availableQuestions.filter((q) => inBlock.has(q.name));
      return <StopItemFields item={item} questions={questions} issues={validationIssues} onChange={onChange} />;
    }
    case "layout":
      return (
        <>
          <LabelField item={item} onChange={onChange} />
          <LayoutForm
            layout={item}
            loopItems={loopItems}
            unitFields={unitFields}
            unitFieldTypes={unitFieldTypes}
            coderQuestions={availableQuestions}
            issues={validationIssues}
            readOnly={readOnly}
            onChange={onChange}
          />
        </>
      );
    case "unit_loop":
      return (
        <>
          <LabelField item={item} onChange={onChange} />
          <UnitLoopForm
            loop={item}
            client={client}
            groups={groups}
            validationIssues={validationIssues}
            unitsContext={unitsContext}
            unitFields={unitFields}
            onChange={onChange}
          />
          <BlockConditionField item={item} {...condition} />
        </>
      );
    case "coder_block":
      return (
        <>
          <LabelField item={item} onChange={onChange} />
          <p className="text-[11px] text-muted-foreground">
            Survey questions and Random groups, asked in order: each coder once. Coders go through the blocks from top
            to bottom.
          </p>
          <BlockConditionField item={item} {...condition} />
        </>
      );
    case "branch":
      return (
        <>
          <LabelField item={item} onChange={onChange} />
          <BranchForm item={item} {...condition} />
        </>
      );
  }
}
