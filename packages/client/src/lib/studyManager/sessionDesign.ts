import type {
  AnyVariableType,
  CoderTopLevelItem,
  CoderUrlParam,
  CoderUnitLoopItem,
  DesignItem,
  EndItem,
  ReferenceScope,
  SessionResponse,
  UnitData,
  VariableValue,
} from "@annotinder/contracts";
import {
  buildScope,
  collectQuestions,
  groupValueName,
  itemName,
  loopDependencies,
  loopStops,
  unitLoops,
  urlParamAnswers,
  urlParamVariables,
} from "@annotinder/contracts";
import { findEnd } from "./items";

/**
 * The design a session codes with, as the server gave it (the coder
 * codebook: only what coding needs), and what StudyManager looks up in it.
 * Empty until the session is loaded.
 */
export class SessionDesign {
  private readonly items: CoderTopLevelItem[];
  /** Each unit loop's key (its id, contracts `unitLoops`): how the coder API and progress refer to it. */
  private readonly loopKeys: Map<CoderUnitLoopItem, string>;
  /** Every question in the codebook. */
  readonly questions: Map<string, AnyVariableType>;
  /** The URL parameters that are design variables: in `$var` with the questions, their values the session's. */
  private readonly urlParams: CoderUrlParam[];
  /** The questions and URL parameters, for building `$var` scopes. */
  private readonly variables: Map<string, AnyVariableType>;
  /** The coder-level ones (experiments too): what a coder-level answer can be for. */
  readonly coderQuestions: Map<string, AnyVariableType>;
  /** Per loop key, the coder-level questions it depends on (frozen once a unit there is saved). */
  private readonly dependencies: Map<string, string[]>;
  /** The session's `$session` values (who the coder is, the design's URL parameters, a crowd's coder's groups). */
  session: Record<string, string>;
  /** A unit loop has “Stop this unit” items: other coders' answers can take units away and bring them back. */
  readonly hasStops: boolean;

  constructor(session?: SessionResponse) {
    this.items = session?.codebook.items ?? [];
    this.loopKeys = new Map(unitLoops(this.items).map(({ key, loop }) => [loop, key]));
    this.dependencies = loopDependencies(this.items);
    const { questions, loopOf } = collectQuestions(this.items);
    this.questions = questions;
    this.coderQuestions = new Map([...questions].filter(([name]) => loopOf.get(name) === null));
    this.urlParams = session?.codebook.urlParams ?? [];
    this.variables = new Map([...urlParamVariables(this.urlParams), ...questions]);
    this.session = session?.session ?? {};
    this.hasStops = unitLoops(this.items).some(({ loop }) => loopStops(loop.children).length > 0);
  }

  /**
   * The items for the step helpers shared with the editor (codebook/tree.ts),
   * typed as full design items: they only read item types, conditions,
   * questions and children, which the coder codebook keeps.
   */
  get stepItems(): DesignItem[] {
    return this.items as DesignItem[];
  }

  /** A loop's key (`loopKeys`). */
  keyOf(loop: CoderUnitLoopItem): string {
    return this.loopKeys.get(loop) ?? "";
  }

  /** The coder-level questions a loop depends on. */
  dependenciesOf(loopKey: string): string[] {
    return this.dependencies.get(loopKey) ?? [];
  }

  /** A top-level step by which it is known as reached (`Position`): a loop by its key, another item by its name. */
  topStepKey(step: DesignItem): string {
    return step.type === "unit_loop" ? `loop:${this.keyOf(step as CoderUnitLoopItem)}` : `item:${itemName(step) ?? ""}`;
  }

  /** The `end` item with this name; null if the design no longer has it. */
  findEnd(name: string): EndItem | null {
    return findEnd(this.items, name);
  }

  /** The coder's groups, given at their first unit block: `$coder.groups` from then on. */
  addGroups(groups: Record<string, string>): void {
    const values = Object.entries(groups).map(([set, group]) => [groupValueName(set), group]);
    this.session = { ...this.session, ...Object.fromEntries(values) };
  }

  /** The scope for scripts and templates: answers, the URL parameters, the unit's data, and the session's values. */
  scope(answers: Record<string, VariableValue>, unit?: UnitData | null): ReferenceScope {
    const params = urlParamAnswers(this.urlParams, this.session);
    return buildScope(this.variables, { ...params, ...answers }, unit, this.session);
  }
}
