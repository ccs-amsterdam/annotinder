import { z } from "zod";
import { IdSchema } from "../common.js";
import type { Condition } from "./condition.js";
import type {
  CoderItem,
  ExperimentItem,
  EndItem,
  InLoopItem,
  TopLevelItem,
  TopLevelQuestionItem,
  UnitLoopItem,
} from "./item.js";
import type { AnyVariableType, ExperimentVariable } from "./variableTypes.js";
import {
  DisplaySchema,
  STUDY_END_NAME,
  urlParamVariable,
  variableParams,
  type SessionItem,
  type UrlParam,
} from "./session.js";
import type { VariableValue } from "../variableValue.js";
import { own } from "../common.js";

// The coder codebook (docs/api/coder.md): what coders' browsers
// get of a codebook, only what the coding client needs: the items in
// order, a coder block's items in its place (with its condition, as a
// branch: coders get no blocks). Unit loops keep
// their layout items, questions and order (the server works out the units).
// Left out: the editor's labels of branches and layouts, how units are handed out (the loop's `units`: filters,
// part, overlap, practice and check settings), the Study entry (its
// values come with the session; of its URL parameters only the names and
// values that make them design variables), and how experiments' conditions are assigned (draw,
// URL parameter, weights, groups to balance within).

/** An experiment's variable as coders get it: its groups' values. */
export type CoderRandomVariable = Pick<ExperimentVariable, "type"> & { options: { value: string }[] };

/** An experiment as coders get it: an invisible step that asks the server for its value. */
export type CoderExperimentItem = Omit<ExperimentItem, "variable"> & { variable: CoderRandomVariable };

export type CoderUnitLoopItem = Omit<UnitLoopItem, "units">;

export type CoderTopLevelItem =
  | TopLevelQuestionItem
  | CoderExperimentItem
  | CoderUnitLoopItem
  | EndItem
  | {
      type: "branch";
      condition: Condition;
      children: CoderTopLevelItem[];
      elseChildren?: CoderTopLevelItem[];
    };

/** A URL parameter as coders get it: a design variable (`$var.<name>`), its value from the session's values. */
export type CoderUrlParam = Pick<UrlParam, "name" | "values">;

/** The coder codebook of a deployed (or previewed) design version. */
export const CoderCodebookSchema = z.object({
  id: IdSchema,
  /** The study's public title (the design's `public.title`); null without one. */
  title: z.string().nullable(),
  /** How the coding screen looks (the Study entry's `display`); absent: the defaults. */
  display: DisplaySchema.optional(),
  items: z.custom<CoderTopLevelItem[]>((v) => Array.isArray(v)),
  /** The URL parameters that are design variables (`coderUrlParams`). */
  urlParams: z.custom<CoderUrlParam[]>((v) => Array.isArray(v)),
});
export type CoderCodebook = z.infer<typeof CoderCodebookSchema>;

/** Strips a codebook's items to what coders get. */
export function toCoderItems(items: readonly TopLevelItem[]): CoderTopLevelItem[] {
  // The study's normal end (the Study entry's `end`): an end item after the last item
  const study = items.find((i) => i.type === "session") as SessionItem | undefined;
  const end: CoderTopLevelItem[] = study?.end
    ? [{ type: "end", name: STUDY_END_NAME, outcome: "complete", ...study.end } as CoderTopLevelItem]
    : [];
  return [...coderItems(items), ...end];
}

/** The URL parameters of a design that are design variables, as coders get them: names and values. */
export function coderUrlParams(items: readonly unknown[]): CoderUrlParam[] {
  return variableParams(items).map(({ name, values }) => (values ? { name, values } : { name }));
}

/** The URL parameters' variables (`urlParamVariable`), by name. */
export function urlParamVariables(params: readonly CoderUrlParam[]): Map<string, AnyVariableType> {
  return new Map(params.map((p) => [p.name, urlParamVariable(p)]));
}

/** The URL parameters' values among a session's values, as the answers of their variables. */
export function urlParamAnswers(
  params: readonly CoderUrlParam[],
  session: Record<string, string>,
): Record<string, VariableValue> {
  return Object.fromEntries(
    params.flatMap(({ name }) => {
      const value = own(session, name);
      return value === undefined ? [] : [[name, { done: true, skip: false, values: [{ value }] }]];
    }),
  );
}

/**
 * The blocks as coders get them: a coder block's items in its place (in a
 * branch with the block's condition, if it has one), unit loops as they are.
 */
function coderItems(items: readonly TopLevelItem[]): CoderTopLevelItem[] {
  return items.flatMap((item): CoderTopLevelItem[] => {
    switch (item.type) {
      case "session":
        return [];
      case "coder_block": {
        const children = coderBlockItems(item.children);
        return item.condition ? [{ type: "branch", condition: item.condition, children }] : children;
      }
      case "unit_loop": {
        // The loop's label stays: it is in the coder's navigation menu
        const loop: CoderUnitLoopItem = { ...item, children: coderLoopItems(item.children) };
        delete (loop as Partial<UnitLoopItem>).units;
        return [loop];
      }
    }
  });
}

/** A coder block's items as coders get them. */
function coderBlockItems(items: readonly CoderItem[]): CoderTopLevelItem[] {
  return items.map((item): CoderTopLevelItem => {
    switch (item.type) {
      case "branch":
        return {
          type: "branch",
          condition: item.condition,
          children: coderBlockItems(item.children),
          ...(item.elseChildren ? { elseChildren: coderBlockItems(item.elseChildren) } : {}),
        };
      case "experiment":
        return coderExperiment(item);
      default:
        return item;
    }
  });
}

/** An experiment as coders get it: its groups' values, not how they are drawn. */
function coderExperiment(item: ExperimentItem): CoderExperimentItem {
  return { ...item, variable: { type: "experiment", options: item.variable.options.map(({ value }) => ({ value })) } };
}

/**
 * A loop's items without the editor's labels of branches and layouts, and
 * experiments without how they are drawn (their values come with the unit).
 */
function coderLoopItems(items: readonly InLoopItem[]): InLoopItem[] {
  return items.map((item): InLoopItem => {
    // The variable's drawing settings stay on the server: coders only read the values
    if (item.type === "experiment") return coderExperiment(item) as unknown as InLoopItem;
    if (item.type !== "branch" && item.type !== "layout") return item;
    const { label: _label, ...rest } = item;
    void _label;
    if (rest.type === "layout") return rest;
    return {
      ...rest,
      children: coderLoopItems(rest.children),
      ...(rest.elseChildren ? { elseChildren: coderLoopItems(rest.elseChildren) } : {}),
    };
  });
}
