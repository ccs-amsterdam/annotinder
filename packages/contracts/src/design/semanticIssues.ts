import { loopTitle, unitLoops, type DesignItem, type LayoutItem } from "./item.js";
import { layoutsByItem, loopSnippets } from "./layoutItems.js";
import type { AnyVariableType } from "./variableTypes.js";
import { optionsSource } from "./optionsFrom.js";
import { parseSimpleCondition, simpleConditionCalls, type Condition, type SimpleCall } from "./condition.js";
import { CHECKABLE_TYPES, type LoopUnits } from "./unitLoop.js";
import { supportsAgreement, supportsStopValue } from "./stop.js";
import {
  RESERVED_SESSION_NAMES,
  RESERVED_URL_KEYS,
  STUDY_END_NAME,
  sessionItem,
  coderDetailParams,
  urlParamVariable,
  variableParams,
  type ParticipantParam,
  type SessionItem,
  type UrlParam,
} from "./session.js";
import type { StudyKind } from "../studyKind.js";
import { forEachItem, holdsCoderItems, loopKey } from "./walk.js";
import { expandSnippets, usesSnippets } from "./snippets.js";
import {
  parseTemplateBlocks,
  templateNames,
  type DisplayNode,
  type FromStage,
  type TemplateNode,
} from "./templateBlocks.js";
import {
  describeQuestion,
  extractReferences,
  parseTemplate,
  referenceShape,
  referenceText,
  type Reference,
  type ReferenceError,
  type ReferenceShape,
} from "./references.js";
import { nameError } from "../common.js";
import { matchesUrlPattern } from "./urlPattern.js";
import { DERIVED_COLUMNS, reservedColumnName, reservedScaleItemName } from "../exportColumns.js";
import { callArgumentProblems } from "./callArguments.js";
import type { DesignIssue } from "./validation.js";

// The checks the item schemas can't make (validation.ts `validateDesignItems`):
// names, structure and references. One walk over the design, in order, so
// each point knows the questions asked before it.

/** Where an issue is: indexes and keys from the items array down. */
export type Path = (string | number)[];
/** An item as stored: any field may be missing; conditions have no name. */
export type RawItem = Partial<DesignItem> & { name?: string };
/** An item of one type, as stored. */
type ItemOf<T extends string> = Extract<RawItem, { type?: T }>;

/** The unit loop around a point of the walk: its key, the snippets texts may use, the layouts that apply where. */
interface LoopContext {
  name: string;
  snippets: Record<string, string>;
  /** Its questions in order (for `::: from` in layouts). */
  order: string[];
  /** The layouts that may apply to each named item (layoutItems.ts). */
  candidates: Map<string, (LayoutItem | null)[]>;
  /** What each layout item shows, once checked (it comes before the questions it applies to). */
  layoutNames: Map<object, TemplateNames>;
  /** Its Random groups: drawn when the unit is handed out, so every item of the block reads them. */
  experiments: string[];
}

/** What a template shows (`templateNames`): what a question's `field` can point at, and what span questions can select in. */
type TemplateNames = { shown: Set<string>; selectable: Set<string> };

/** The texts of an end (an end item, or the Study entry's `end`), as stored. */
type EndTexts = { message?: unknown; redirectUrl?: unknown; redirectSetting?: unknown };

/** What kind of template is checked: each allows other things. */
type TemplateKind = "layout" | "text" | "set" | "url";

/** Where references are checked, and what they may refer to there. */
interface RefContext {
  path: Path;
  /** The unit loop around this point (null at the top level). */
  loop: string | null;
  /** Questions answered before this point. */
  available: ReadonlySet<string>;
  /** The snippets of the loop around this point (`[[name]]` in its templates). */
  snippets?: Readonly<Record<string, string>>;
  /** The question whose text this is (it can't refer to itself). */
  self?: string;
  /** Questions inside the condition being checked. */
  inside?: ReadonlySet<string>;
  /** In a loop's layout: the loop's questions in order (`::: from` stages make the ones before them available). */
  loopOrder?: string[];
}

/** One end of a relation rule, as validation reads it (unparsed). */
type RuleEnd = { variable?: string; values?: string[] };

/** A question's answer type as validation reads it (unparsed). */
type RawVariable = {
  type?: string;
  question?: unknown;
  options?: { value?: unknown }[];
  rules?: { from?: RuleEnd; to?: RuleEnd; options?: unknown[] }[];
  optionsFrom?: { from?: unknown };
};

/** An experiment's settings as validation reads them (unparsed). */
type RawExperiment = {
  type?: unknown;
  stratify?: unknown;
  draw?: unknown;
  param?: unknown;
  options?: unknown;
};

/** A practice or check unit's right answers as validation reads them (unparsed). */
type RawUnitCheck = { questions?: unknown; health?: EndTexts };

/**
 * Who a study's coders are, as validation checks its design for them: the
 * kind (a team's design has no URL parameters) and a crowd's participant
 * id (a URL key the design can't use). Left out: not checked.
 */
export interface DesignStudy {
  kind?: StudyKind;
  participantParam?: ParticipantParam | null;
}

/** What the item schemas can't check: names, structure, references (see validateDesignItems). */
export function semanticIssues(items: unknown[], study: DesignStudy = {}): DesignIssue[] {
  return new SemanticChecker(items, study).check();
}

/** One check of a design: what it found so far, and what the walk has seen. */
class SemanticChecker {
  private readonly issues: DesignIssue[] = [];
  /** Issues reported, by path and message: a reference can be checked twice (as text and as a value). */
  private readonly reported = new Set<string>();
  /** Every design variable (name -> type: the questions, Random groups and URL parameters), and the key of the loop it is in. */
  private readonly questions: Map<string, AnyVariableType>;
  private readonly loopOf: Map<string, string | null>;
  /** Loop key -> how messages call it. */
  private readonly loopTitles: Map<string, string>;
  /** URL parameters that are design variables. */
  private readonly params: Set<string>;
  /** URL parameters that are coder details: not usable in the design. */
  private readonly coderDetails: Set<string>;
  /** Item names so far, by the name in lower case: names are unique without regard to capitals. */
  private readonly seenNames = new Map<string, string>();
  /** Span questions seen so far: name -> their loop and option values (what relation rules can name). */
  private readonly spanVariables = new Map<string, { loop: string | null; values: Set<string> }>();
  /** Coder-level variables seen so far (URL parameters from the start). */
  private readonly coderAvailable: Set<string>;
  /** Questions of the current loop seen so far. */
  private loopAvailable = new Set<string>();

  constructor(
    private readonly items: unknown[],
    private readonly study: DesignStudy,
  ) {
    ({ questions: this.questions, loopOf: this.loopOf } = collectQuestions(items));
    this.loopTitles = new Map(unitLoops(items).map(({ key, loop }) => [key, loopTitle(loop)]));
    const params = variableParams(items);
    this.params = new Set(params.map((p) => p.name));
    for (const p of params) {
      if (this.questions.has(p.name)) continue;
      this.questions.set(p.name, urlParamVariable(p));
      this.loopOf.set(p.name, null);
    }
    this.coderAvailable = new Set(this.params);
    this.coderDetails = new Set(coderDetailParams(items).map((p) => p.name));
  }

  /** Walks the design, then checks what needs all of it. */
  check(): DesignIssue[] {
    this.walk(this.items, [], null);
    this.checkStudyEnd();
    this.checkLoopIds();
    return this.issues;
  }

  /** Reports an issue (once). */
  private issue(path: Path, message: string, warning = false): void {
    const key = `${path.join("/")}\u0000${message}`;
    if (this.reported.has(key)) return;
    this.reported.add(key);
    this.issues.push(warning ? { path, message, warning } : { path, message });
  }

  private refErrors(errors: ReferenceError[], path: Path): void {
    errors.forEach((e) => this.issue(path, e.message));
  }

  // ---- references ------------------------------------------------------------

  /**
   * Checks a reference where it is used: it must exist, be available at that
   * point (asked before, not in another loop), and fit the question's type.
   * Returns its shape, or null if it can't be used here.
   */
  private checkRef(ref: Reference, ctx: RefContext): ReferenceShape | null {
    const text = referenceText(ref);
    // Session values exist everywhere: the built-in ones.
    if (ref.ns === "session") {
      const name = ref.path[0];
      if (this.coderDetails.has(name)) return (this.issue(ctx.path, `${text}: ${coderDetailProblem(name)}`), null);
      if (this.params.has(name))
        return (
          this.issue(ctx.path, `${text}: URL parameter '${name}' is a design variable: $var.${name}.value`),
          null
        );
      if (!(RESERVED_SESSION_NAMES as readonly string[]).includes(name))
        return (this.issue(ctx.path, `${text}: $session has only ${RESERVED_SESSION_NAMES.join(", ")}`), null);
      return referenceShape(this.questions, ref);
    }
    // A coder's groups exist everywhere (null before their first unit block); which group sets there are is the units'
    if (ref.ns === "coder") return this.checkShape(referenceShape(this.questions, ref), ctx);
    if (ref.ns !== "var") {
      if (ctx.loop === null) return (this.issue(ctx.path, `${text} can only be used in unit blocks`), null);
      return referenceShape(this.questions, ref);
    }
    if (this.coderDetails.has(ref.path[0]))
      return (this.issue(ctx.path, `${text}: ${coderDetailProblem(ref.path[0])}`), null);
    const problem = this.varRefProblem(ref.path[0], ctx);
    if (problem) return (this.issue(ctx.path, `${text}: ${problem}`), null);
    return this.checkShape(referenceShape(this.questions, ref), ctx);
  }

  /** Reports a shape's problem or warning; the shape. */
  private checkShape(shape: ReferenceShape, ctx: RefContext): ReferenceShape {
    if (!shape.ok) this.issue(ctx.path, shape.reason);
    else if (shape.warning) this.issue(ctx.path, shape.warning, true);
    return shape;
  }

  /** Why a `$var` reference to a question can't be used here; null if it can. */
  private varRefProblem(name: string, ctx: RefContext): string | null {
    const where = this.loopOf.get(name);
    if (where === undefined) return `'${name}' is not a question`;
    if (name === ctx.self) return "a question can't refer to itself";
    if (ctx.inside?.has(name)) return `'${name}' is inside this condition`;
    if (where !== null && where !== ctx.loop)
      return `'${name}' belongs to another unit block (${this.loopTitles.get(where)})`;
    if (ctx.available.has(name)) return null;
    // In a layout, the loop's own answers exist from their question on: `::: from` says from where.
    if (ctx.loopOrder?.includes(name)) {
      const next = ctx.loopOrder[ctx.loopOrder.indexOf(name) + 1];
      return `'${name}' is answered in this unit block; use it inside ${next ? `::: from ${next}` : "a ::: from block of a later question"}`;
    }
    return `'${name}' is asked after this point`;
  }

  /** The references in a script. */
  private checkScript(script: string, ctx: RefContext): void {
    const { references, errors } = extractReferences(script);
    this.refErrors(errors, ctx.path);
    for (const ref of references) this.checkRef(ref, ctx);
  }

  /** The arguments of a helper call in a simple condition: their number, and that they are values of the question. */
  private checkCall(call: SimpleCall, ctx: RefContext): void {
    if (call.group) return;
    const variable = this.questions.get(call.question);
    const path = call.item ? [call.question, "items", call.item, call.method] : [call.question, call.method];
    const shape = variable && referenceShape(this.questions, { ns: "var", path, call: true });
    if (!variable || !shape?.ok) return;
    for (const problem of callArgumentProblems(variable, call)) this.issue(ctx.path, problem);
  }

  /** A condition's script: its references, and in a simple condition its helper calls. */
  private checkConditionScript(script: string, ctx: RefContext): void {
    this.checkScript(script, ctx);
    const simple = parseSimpleCondition(script);
    if (simple) for (const call of simpleConditionCalls(simple)) this.checkCall(call, ctx);
  }

  /** A branch's or a loop's condition: not empty, no snippets, and its script. */
  private checkCondition(condition: Condition | undefined, ctx: RefContext): void {
    if (!condition || typeof condition !== "object") return;
    const path = [...ctx.path, "script"];
    if (!condition.script?.trim()) this.issue(path, "The script is empty");
    if (usesSnippets(condition.script ?? ""))
      this.issue(
        path,
        "Snippets ([[name]]) can only be used in How the unit looks and the texts of annotation questions; in How the unit looks, `::: if [[name]]` works",
      );
    this.checkConditionScript(condition.script ?? "", { ...ctx, path });
  }

  // ---- templates -------------------------------------------------------------

  /**
   * Checks a template's blocks (their structure and conditions; `from`
   * stages only in a layout). Returns the context at a place in it: inside
   * `from` stages, the loop's questions before theirs are available too.
   */
  private checkBlocks(source: string, ctx: RefContext, kind: TemplateKind): (at: number) => RefContext {
    const blocks = parseTemplateBlocks(source);
    this.refErrors(blocks.errors, ctx.path);
    if (blocks.hasBlocks && (kind === "set" || kind === "url")) this.issue(ctx.path, "Blocks (:::) can't be used here");
    const { stages, conditions } = blockParts(blocks.nodes);
    for (const stage of stages) {
      if (kind !== "layout") this.issue(ctx.path, "::: from only works in How the unit looks");
      else if (!ctx.loopOrder?.includes(stage.question))
        this.issue(ctx.path, `::: from ${stage.question}: '${stage.question}' is not a question of this unit block`);
    }
    const ctxAt = (at: number): RefContext => {
      const order = ctx.loopOrder ?? [];
      const before = stages
        .filter((stage) => at >= stage.bodyStart && at < stage.bodyEnd && order.includes(stage.question))
        .flatMap((stage) => order.slice(0, order.indexOf(stage.question)));
      return before.length ? { ...ctx, available: new Set([...ctx.available, ...before]) } : ctx;
    };
    for (const { script, at } of conditions) this.checkConditionScript(script, ctxAt(at));
    return ctxAt;
  }

  /**
   * Checks a template. Returns its names (templateNames): what a question's
   * `field` can point at, and what span questions can select in.
   */
  private checkTemplate(raw: unknown, ctx: RefContext, kind: TemplateKind): TemplateNames {
    const empty = { shown: new Set<string>(), selectable: new Set<string>() };
    if (typeof raw !== "string") return empty;
    const source = this.expandedTemplate(raw, ctx);
    if (source === null) return empty;
    const parsed = parseTemplate(source);
    this.refErrors(parsed.errors, ctx.path);

    const ctxAt = this.checkBlocks(source, ctx, kind);
    const displays = displayBlocks(source);
    for (const segment of parsed.segments) {
      if (segment.type !== "expression") continue;
      const here = ctxAt(segment.start);
      if (kind === "set" || kind === "url") this.checkPlainReference(segment, here, kind);
      else this.checkExpression(segment, here, displays);
      for (const ref of segment.references) {
        const shape = this.checkRef(ref, here);
        if (kind === "set" && shape?.ok && shape.array)
          this.issue(here.path, `${referenceText(ref)} holds a list; a set name needs a single value`);
        if (kind === "url" && ref.ns === "unit")
          this.issue(here.path, `${referenceText(ref)}: redirect URLs can only use $var and $session references`);
      }
    }
    const named = displays.flatMap((d) => (d.name ? [d.name] : []));
    for (const name of new Set(named.filter((n, i) => named.indexOf(n) !== i))) {
      this.issue(ctx.path, `Two blocks are named '${name}': names must be unique`);
    }
    const names = templateNames(source);
    return { shown: new Set(names.shown), selectable: new Set(names.selectable) };
  }

  /**
   * A template as it will be shown: in a loop, with its snippets put in;
   * elsewhere snippets can't be used. Null: cut off, what is left can't be
   * checked.
   */
  private expandedTemplate(raw: string, ctx: RefContext): string | null {
    if (!ctx.snippets) {
      if (usesSnippets(raw))
        this.issue(
          ctx.path,
          "Snippets ([[name]]) can only be used in How the unit looks and the texts of annotation questions",
        );
      return raw;
    }
    const expanded = expandSnippets(raw, ctx.snippets);
    expanded.errors.forEach((e) => this.issue(ctx.path, e));
    return expanded.tooLarge ? null : expanded.source;
  }

  /** In a set name or redirect URL: only a plain reference, without a suffix. */
  private checkPlainReference(segment: ExpressionSegment, here: RefContext, kind: "set" | "url"): void {
    const what = kind === "url" ? "Redirect URLs" : "Set names";
    if (!segment.ref)
      this.issue(
        here.path,
        `${what} can only use ${kind === "url" ? "$var and $session" : "$var"} references, not {{ }}`,
      );
    else if (segment.ref.suffix) this.issue(here.path, `${what} can't use ::${segment.ref.suffix}`);
  }

  /** A `{{ }}` expression in a text or layout: its script, where its suffix goes, none inside a typed block. */
  private checkExpression(segment: ExpressionSegment, here: RefContext, displays: DisplayNode[]): void {
    this.refErrors(extractReferences(segment.script).errors, here.path);
    // `{{ $unit.text::markdown }}`: the suffix goes after the braces.
    const inside = /::(text|markdown|image|audio|video|html)\b/.exec(segment.script);
    if (!segment.ref && inside) this.issue(here.path, `A suffix goes after the }}: {{ ... }}::${inside[1]}`);
    const display = displays.find((d) => segment.start >= d.bodyStart && segment.start < d.bodyEnd);
    if (display && segment.suffix !== "text") {
      this.issue(
        here.path,
        `Inside a ::: ${display.kind} block values are put in as they are: leave out ::${segment.suffix}`,
      );
    }
  }

  /**
   * An end's message and redirect (an end item's, or the study's normal
   * end). They are shown outside the loop's layout: no snippets.
   */
  private checkEndTexts(end: EndTexts, path: Path, loop: string | null, available: ReadonlySet<string>): void {
    const ctx = { loop, available, snippets: undefined };
    this.checkTemplate(end.message, { ...ctx, path: [...path, "message"] }, "text");
    this.checkTemplate(end.redirectUrl, { ...ctx, path: [...path, "redirectUrl"] }, "url");
    if (typeof end.redirectUrl === "string" && !/^https?:\/\//.test(end.redirectUrl))
      this.issue([...path, "redirectUrl"], "The redirect URL must start with https:// (or http://)");
    if (typeof end.redirectUrl === "string" && typeof end.redirectSetting === "string")
      this.issue([...path, "redirectSetting"], "Give a redirect URL or a deployment setting, not both");
  }

  // ---- unit loops and layouts ------------------------------------------------

  /**
   * A loop's practice and check questions: questions of this loop with
   * answers compared by value; the end of a check's health, like an end
   * item's.
   */
  private checkUnitChecks(
    loop: { units?: Partial<LoopUnits> | null },
    itemPath: Path,
    loopName: string,
    loopQuestions: ReadonlySet<string>,
  ) {
    const units = loop.units && typeof loop.units === "object" ? loop.units : null;
    const path = [...itemPath, "units"];
    const checks = { practice: units?.practiceAnswers, check: units?.checkAnswers };
    for (const [kind, settings] of Object.entries(checks) as ["practice" | "check", RawUnitCheck | undefined][]) {
      if (!settings) continue;
      this.checkCheckedQuestions(kind, settings, [...path, `${kind}Answers`], loopQuestions);
      const health = settings.health;
      if (health && typeof health === "object") {
        const available = new Set([...this.coderAvailable, ...loopQuestions]);
        this.checkEndTexts(health, [...path, `${kind}Answers`, "health"], loopName, available);
      }
    }
  }

  /** A check's questions: of this loop, with answers that can be compared to a right one. */
  private checkCheckedQuestions(
    kind: "practice" | "check",
    settings: RawUnitCheck,
    path: Path,
    loopQuestions: ReadonlySet<string>,
  ): void {
    (Array.isArray(settings.questions) ? settings.questions : []).forEach((entry: unknown, q) => {
      const at = [...path, "questions", q, "question"];
      const name = (entry as { question?: unknown } | null)?.question;
      if (typeof name !== "string" || !loopQuestions.has(name))
        return this.issue(
          at,
          `${kind === "check" ? "Check" : "Practice"} question '${String(name)}' is not a question of this unit block`,
        );
      const type = this.questions.get(name)?.type;
      if (!(CHECKABLE_TYPES as readonly string[]).includes(type ?? "")) {
        this.issue(
          at,
          `'${name}' can't be checked against a right answer: ${describeQuestion(this.questions.get(name)!)} (use nominal, ordinal, swipe or numeric)`,
        );
      }
    });
  }

  /** The messages on wrong practice answers: the loop's, and each question's. */
  private checkPracticeMessages(
    loop: { units?: Partial<LoopUnits> | null; children?: unknown },
    itemPath: Path,
    loopName: string,
    loopQuestions: ReadonlySet<string>,
  ) {
    const practice = loop.units?.practiceAnswers;
    const path = [...itemPath, "units", "practiceAnswers"];
    const context = (at: Path) => ({
      path: at,
      loop: loopName,
      available: new Set([...this.coderAvailable, ...loopQuestions]),
      snippets: loopSnippets(loop.children),
    });
    this.checkTemplate(practice?.message, context([...path, "message"]), "text");
    (Array.isArray(practice?.questions) ? practice.questions : []).forEach((q: unknown, i) =>
      this.checkTemplate(
        (q as { message?: unknown } | null)?.message,
        context([...path, "questions", i, "message"]),
        "text",
      ),
    );
  }

  /** A loop's units settings; what its walk needs to check layouts and the questions after them. */
  private checkLoop(item: RawItem, itemPath: Path, loopName: string): LoopContext {
    const loop = item as { units?: Partial<LoopUnits> | null; children?: unknown };
    const loopQuestions = questionNames(loop.children);
    // Shown after a wrong answer to the loop's questions
    this.checkPracticeMessages(loop, itemPath, loopName, loopQuestions);
    this.checkUnitChecks(loop, itemPath, loopName, loopQuestions);
    return {
      name: loopName,
      snippets: loopSnippets(loop.children),
      order: [...loopQuestions],
      candidates: layoutsByItem(loop.children),
      layoutNames: new Map(),
      experiments: unitExperiments(loop.children),
    };
  }

  /** A layout item's template (with its own snippets): what it shows, for the questions after it. */
  private checkLayoutItem(item: RawItem, itemPath: Path, loop: LoopContext): void {
    const layout = item as { template?: unknown; snippets?: Record<string, string>; highlight?: unknown };
    if (typeof layout.template !== "string") return;
    const names = this.checkTemplate(
      layout.template,
      {
        path: [...itemPath, "template"],
        loop: loop.name,
        available: new Set([...this.coderAvailable, ...loop.experiments]),
        snippets: layout.snippets ?? {},
        loopOrder: loop.order,
      },
      "layout",
    );
    loop.layoutNames.set(item, names);
    this.checkHighlightFields(layout.highlight, [...itemPath, "highlight"], names.shown);
  }

  /** A layout's highlights search the fields they name: unit fields and named text blocks the layout shows. */
  private checkHighlightFields(highlights: unknown, path: Path, shown: ReadonlySet<string>): void {
    (Array.isArray(highlights) ? (highlights as ({ fields?: unknown } | null)[]) : []).forEach((highlight, h) => {
      for (const field of Array.isArray(highlight?.fields) ? (highlight.fields as unknown[]) : []) {
        if (typeof field !== "string" || shown.has(`unit.${field}`) || shown.has(field)) continue;
        this.issue(
          [...path, h, "fields"],
          `Highlight field '${field}' is not shown in How the unit looks (as $unit.${field} or a ::: text block named '${field}')`,
        );
      }
    });
  }

  /**
   * A loop question's focus and span fields: shown by each layout that may
   * apply to it (layoutItems.ts), as plain text for span fields.
   */
  private checkShownByLayouts(item: RawItem, itemPath: Path, loop: LoopContext): void {
    const variable = (item as { variable?: unknown }).variable as
      { type?: string; fields?: unknown; focus?: unknown } | undefined;
    const focus = strings(variable?.focus);
    const fields = variable?.type === "span" ? strings(variable.fields) : [];
    if (focus.length === 0 && fields.length === 0) return;
    const layouts = (loop.candidates.get(item.name ?? "") ?? []).filter((c) => c !== null);
    if (layouts.length === 0) {
      if (focus.length > 0)
        this.issue(
          [...itemPath, "variable", "focus"],
          "Nothing shows the unit before this question (How the unit looks): there is nothing to focus",
        );
      if (fields.length > 0)
        this.issue(
          [...itemPath, "variable", "fields"],
          `Span question '${item.name}' selects text in the unit, but nothing shows the unit before it (How the unit looks)`,
        );
      return;
    }
    for (const layout of layouts) {
      const names = loop.layoutNames.get(layout);
      if (!names) continue;
      const which = layouts.length > 1 ? ` '${layout.label?.trim() || "How the unit looks"}'` : "";
      for (const id of focus)
        if (!names.shown.has(id))
          this.issue(
            [...itemPath, "variable", "focus"],
            `'${id}' is not shown in How the unit looks${which}${idHint(id)}`,
          );
      for (const field of fields) {
        if (names.selectable.has(`unit.${field}`)) continue;
        this.issue(
          [...itemPath, "variable", "fields"],
          `Span question '${item.name}' selects text in the unit field '${field}', but How the unit looks${which} doesn't show it as plain text ($unit.${field})`,
        );
      }
    }
  }

  // ---- the Study entry and experiments ---------------------------------------

  /**
   * The Study entry: first, once, top level; URL parameters only in a
   * crowd's design, their names and keys unique, and no key the link's
   * own or the participant id's.
   */
  private checkSession(item: RawItem, itemPath: Path, index: number, nested: boolean): void {
    if (nested || index !== 0)
      this.issue([...itemPath, "type"], "The Session item comes first in the design, at the top");
    if (this.items.filter((i) => (i as { type?: unknown } | null)?.type === "session").length > 1)
      this.issue([...itemPath, "type"], "A design has one Session item");
    const session = item as unknown as Partial<SessionItem>;
    const params = Array.isArray(session.urlParams) ? session.urlParams : [];
    if (this.study.kind === "team" && params.length > 0)
      this.issue(
        [...itemPath, "urlParams"],
        "A team's study has no URL parameters (only a crowd's links carry them): remove them",
      );
    this.checkUrlParamNames(params, itemPath);
    this.checkUrlParamDefaults(params, itemPath);
  }

  /**
   * URL parameters' names and keys: unique (a design variable's name, among
   * the items' names: `checkName` finds an item with it), and no key the
   * link's own, tracking's or the participant id's.
   */
  private checkUrlParamNames(params: UrlParam[], itemPath: Path): void {
    const names = params.map((p) => p?.name);
    names.forEach((name, i) => {
      if (name && names.indexOf(name) !== i)
        this.issue([...itemPath, "urlParams", i, "name"], `Two URL parameters are named '${name}'`);
      else if (typeof name === "string" && this.params.has(name)) this.seenNames.set(name.toLowerCase(), name);
    });
    const keys = params.map((p) => p?.param ?? p?.name);
    const participantKey = this.study.participantParam?.param;
    const at = [...itemPath, "urlParams"];
    keys.forEach((key, i) => {
      if (keys.indexOf(key) !== i) this.issue(at, `Two URL parameters use the key '${key}'`);
      if (key !== undefined && key === participantKey)
        this.issue(at, `'${key}' is the link's participant id (in Settings): use another key`);
      if (key === "source")
        this.issue(at, "'source' is always accepted as a URL parameter (tracking): use another key");
      if (key !== undefined && RESERVED_URL_KEYS.includes(key))
        this.issue(at, `'${key}' is part of every study link (${RESERVED_URL_KEYS.join(", ")}): use another key`);
    });
  }

  /** A URL parameter's default: one of its values, matching its pattern. */
  private checkUrlParamDefaults(params: UrlParam[], itemPath: Path): void {
    params.forEach((p, i) => {
      if (p?.default !== undefined && p.values && !p.values.some((v) => v.value === p.default))
        this.issue([...itemPath, "urlParams", i, "default"], `The default '${p.default}' is not one of the values`);
      if (p?.default !== undefined && typeof p.pattern === "string" && !matchesUrlPattern(p.default, p.pattern))
        this.issue([...itemPath, "urlParams", i, "default"], `The default '${p.default}' doesn't match the pattern`);
    });
  }

  /**
   * An experiment: in a coder block, a condition from a URL parameter of the
   * Study entry, whose values are the conditions; stratified on earlier
   * answers or session values. In a unit block (`checkUnitExperiment`): only
   * conditions and weights.
   */
  private checkExperiment(item: RawItem, itemPath: Path, inLoop: boolean, available: ReadonlySet<string>): void {
    const variable = (item as { variable?: unknown }).variable as RawExperiment | undefined;
    if (variable?.type !== "experiment") return;
    if (inLoop) return this.checkUnitExperiment(item, itemPath, variable);
    if (typeof variable.param === "string")
      this.checkConditionParam(item, variable, variable.param, [...itemPath, "variable", "param"]);
    this.checkStratify(item, variable, [...itemPath, "variable", "stratify"], available);
  }

  /**
   * Random groups in a unit block, drawn for each unit when the server
   * hands it out: directly in the block, at random (by weight), without a
   * URL parameter.
   */
  private checkUnitExperiment(item: RawItem, itemPath: Path, variable: RawExperiment): void {
    // Directly in the block: [block, "children", index]
    if (itemPath.length !== 3)
      this.issue(
        [...itemPath, "type"],
        `Random groups '${item.name}' go directly in the unit block, not in “Only for some coders”`,
      );
    if (variable.param !== undefined)
      this.issue(
        [...itemPath, "variable", "param"],
        `Random groups '${item.name}' in a unit block are drawn for each unit: no URL parameter`,
      );
    if (variable.draw !== "random")
      this.issue(
        [...itemPath, "variable", "draw"],
        `Random groups '${item.name}' in a unit block are drawn at random for each unit: not balanced`,
      );
  }

  /** A condition from a URL parameter: the parameter is declared, and its values are the conditions. */
  private checkConditionParam(item: RawItem, variable: RawExperiment, name: string, at: Path): void {
    const param = (sessionItem(this.items)?.urlParams ?? []).find((p) => p?.name === name) as UrlParam | undefined;
    const options = Array.isArray(variable.options)
      ? (variable.options as { value?: unknown }[]).map((o) => String(o?.value))
      : null;
    if (!param)
      return this.issue(at, `Random groups '${item.name}': no URL parameter '${name}' (declare it in the Study entry)`);
    if (param.coderDetail) return this.issue(at, `Random groups '${item.name}': ${coderDetailProblem(name)}`);
    if (!param.values)
      return this.issue(
        at,
        `Random groups '${item.name}': list the values of URL parameter '${param.name}' (its values are the groups)`,
      );
    if (!options) return;
    const values = param.values.map((v) => v.value);
    const missing = values.filter((v) => !options.includes(v));
    const unused = options.filter((v) => !values.includes(v));
    if (missing.length > 0 || unused.length > 0)
      this.issue(
        at,
        `Random groups '${item.name}': the values of URL parameter '${param.name}' must be its conditions` +
          (missing.length > 0 ? ` (not a condition: ${missing.join(", ")})` : "") +
          (unused.length > 0 ? ` (not a value: ${unused.join(", ")})` : ""),
      );
  }

  /** Groups for a balanced draw: answers given before it (URL parameters too), or built-in session values. */
  private checkStratify(item: RawItem, variable: RawExperiment, at: Path, available: ReadonlySet<string>): void {
    for (const name of Array.isArray(variable.stratify) ? (variable.stratify as string[]) : []) {
      const session = name.startsWith("session.") ? name.slice("session.".length) : null;
      if (this.coderDetails.has(name)) {
        this.issue(at, `Random groups '${item.name}': ${coderDetailProblem(name)}`);
        continue;
      }
      const known =
        session !== null ? (RESERVED_SESSION_NAMES as readonly string[]).includes(session) : available.has(name);
      if (!known)
        this.issue(
          at,
          `Random groups '${item.name}': balanced within '${name}', which is not a question before it, a URL parameter or a session value (session.<name>)`,
        );
    }
  }

  // ---- the walk --------------------------------------------------------------

  /** Checks a list of items, in order, and the items in them. */
  private walk(itemList: unknown, currentPath: Path, loop: LoopContext | null): void {
    if (!Array.isArray(itemList)) return;
    itemList.forEach((rawItem, index) => {
      if (!rawItem || typeof rawItem !== "object") return;
      this.checkItem(rawItem as RawItem, [...currentPath, index], index, currentPath.length > 0, loop);
    });
  }

  /** One item (`nested`: not at the top level), and the items in it. */
  private checkItem(item: RawItem, itemPath: Path, index: number, nested: boolean, loop: LoopContext | null): void {
    const available = loop ? new Set([...this.coderAvailable, ...this.loopAvailable]) : this.coderAvailable;
    if (item.type === "session") return this.checkSession(item, itemPath, index, nested);
    // Blocks only at the top level
    if (nested && item.type === "unit_loop" && !loop)
      this.issue(
        [...itemPath, "type"],
        "A unit block is a block of its own: not inside a coder block or “Only for some coders” (give the unit block a condition instead)",
      );
    if (nested && item.type === "coder_block")
      this.issue([...itemPath, "type"], "A coder block goes at the top level, not inside another item");
    if (item.type === "layout") {
      if (loop) this.checkLayoutItem(item, itemPath, loop);
      else this.issue([...itemPath, "type"], "How the unit looks shows a unit: it goes in a unit block");
      return;
    }
    // Branches and loops have no name: nothing refers to them by name (a loop is identified by its id)
    if (item.type === "stop") return this.checkStop(item, itemPath, loop);
    if (item.type !== "branch" && item.type !== "unit_loop" && item.type !== "coder_block")
      this.checkName(item, itemPath);
    if (item.type === "experiment") {
      this.checkExperiment(item, itemPath, loop !== null, available);
      if (item.name && !loop) this.coderAvailable.add(item.name);
    }
    if (item.type === "question") this.checkQuestion(item, itemPath, loop, available);

    if (item.type === "unit_loop") this.checkUnitLoop(item, itemPath, loop);
    else if (item.type === "coder_block") this.checkCoderBlock(item, itemPath);
    else if (item.type === "branch") this.checkBranch(item, itemPath, loop, available);
    else if (item.type === "end") this.checkEndTexts(item as EndTexts, itemPath, loop?.name ?? null, available);
    else if (item.type === "question") this.checkAnswerType(item, itemPath, loop);
  }

  /**
   * A stop item ("Stop this unit", stop.ts): directly in a unit block, its
   * rules on questions above it in that block that can agree or have the value.
   */
  private checkStop(item: RawItem, itemPath: Path, loop: LoopContext | null): void {
    if (!loop) return this.issue([...itemPath, "type"], "“Stop this unit” goes in a unit block");
    // Directly in the block: [block, "children", index]
    if (itemPath.length !== 3)
      this.issue(
        [...itemPath, "type"],
        "“Stop this unit” goes directly in the unit block, not in “Only for some coders”",
      );
    const { reason, when: rules } = item as { reason?: unknown; when?: unknown };
    if (typeof reason === "string" && !reason.trim())
      this.issue([...itemPath, "reason"], "Give the reason the unit stops, e.g. done or irrelevant");
    if (Array.isArray(rules) && rules.length === 0)
      this.issue([...itemPath, "when"], "Add a rule: when the unit stops");
    (Array.isArray(rules) ? (rules as { question?: unknown; agree?: unknown; value?: unknown }[]) : []).forEach(
      (rule, r) => this.checkStopRule(rule, [...itemPath, "when", r], loop),
    );
    if ((item as { scope?: { for?: unknown } }).scope?.for === "me") this.checkStopForMe(item, itemPath);
  }

  /**
   * A stop item for me: its rules are on the coder's own answer (an
   * answered value, by 1 coder), and it has no blocks (it counts in all the
   * coder's later unit blocks).
   */
  private checkStopForMe(item: RawItem, itemPath: Path): void {
    const { when: rules, scope } = item as { when?: unknown; scope: { blocks?: unknown } };
    if (scope.blocks !== undefined)
      this.issue(
        [...itemPath, "scope", "blocks"],
        "For the coder only, the unit is skipped in all their later unit blocks: leave out the unit blocks",
      );
    (Array.isArray(rules) ? (rules as { agree?: unknown; coders?: unknown }[]) : []).forEach((rule, r) => {
      if (rule?.agree !== undefined)
        this.issue(
          [...itemPath, "when", r, "agree"],
          "For the coder only, a rule is on their own answer: coders agreeing means nothing for one coder",
        );
      else if (rule?.coders !== undefined && rule.coders !== 1)
        this.issue([...itemPath, "when", r, "coders"], "For the coder only, a rule counts 1 coder: the coder");
    });
  }

  /** A stop rule's question: above it in the block, one that can agree (`agree`) or has the value. */
  private checkStopRule(
    rule: { question?: unknown; agree?: unknown; value?: unknown } | null,
    at: Path,
    loop: LoopContext,
  ): void {
    const name = rule?.question;
    if (typeof name !== "string") return;
    const path = [...at, "question"];
    if (!this.loopAvailable.has(name))
      return this.issue(
        path,
        this.loopOf.get(name) === loop.name
          ? `'${name}' is asked after “Stop this unit”: a rule can only use the questions above it`
          : `'${name}' is not a question of this unit block`,
      );
    const variable = this.questions.get(name)!;
    if (rule!.agree !== undefined && !supportsAgreement(variable))
      return this.issue(
        path,
        `Coders can't give “the same answer” to '${name}': ${describeQuestion(variable)} (use nominal with one answer, ordinal or swipe)`,
      );
    if (rule!.value === undefined) return;
    if (!supportsStopValue(variable))
      return this.issue(path, `'${name}' has no options to answer: ${describeQuestion(variable)}`);
    const options = (variable as { options?: { value: unknown }[]; optionsFrom?: unknown }).options ?? [];
    const fromData = (variable as { optionsFrom?: unknown }).optionsFrom !== undefined;
    if (!fromData && !options.some((o) => String(o.value) === String(rule!.value)))
      this.issue([...at, "value"], `'${String(rule!.value)}' is not an option of '${name}'`);
  }

  /** A named item's name: valid, not the study's end's, unique without regard to capitals, not a download column. */
  private checkName(item: RawItem, itemPath: Path): void {
    const at = [...itemPath, "name"];
    if (!item.name || item.name.trim() === "") return this.issue(at, "Item name cannot be empty");
    const problem = nameError(item.name);
    if (problem) this.issue(at, `Name '${item.name}': ${problem}`);
    if (item.name === STUDY_END_NAME) this.issue(at, `'${STUDY_END_NAME}' is the study's own end: choose another name`);
    // Unique without regard to capitals: SPSS, Stata and spreadsheets don't tell `Topic` from `topic`
    const sameName = this.seenNames.get(item.name.toLowerCase());
    if (sameName === item.name) this.issue(at, `Duplicate name '${item.name}'`);
    else if (sameName !== undefined)
      this.issue(at, `The names '${sameName}' and '${item.name}' differ only in capitals: give one another name`);
    else this.seenNames.set(item.name.toLowerCase(), item.name);
    // A question is a column of the data download, next to the download's own columns
    if ((item.type === "question" || item.type === "experiment") && reservedColumnName(item.name))
      this.issue(
        at,
        `'${item.name}' is a column of the data download (as are session_id, coder, link, started, …): choose another name`,
      );
    this.checkScaleItemNames(item, itemPath);
  }

  /** A scale's items are columns `question.item`: unique without regard to capitals, and not a question's extra columns. */
  private checkScaleItemNames(item: RawItem, itemPath: Path): void {
    const variable = (item as { variable?: { type?: unknown; items?: unknown } }).variable;
    if (variable?.type !== "scale" || !Array.isArray(variable.items)) return;
    const seenItems = new Map<string, string>();
    variable.items.forEach((scaleItem: { name?: unknown } | null, i: number) => {
      const name = scaleItem?.name;
      if (typeof name !== "string") return;
      const at = [...itemPath, "variable", "items", i, "name"];
      const sameName = seenItems.get(name.toLowerCase());
      if (sameName !== undefined && sameName !== name)
        this.issue(at, `The item names '${sameName}' and '${name}' differ only in capitals: give one another name`);
      seenItems.set(name.toLowerCase(), name);
      if (reservedScaleItemName(name))
        this.issue(
          at,
          `A scale item can't be called '${name}': ${item.name}.${name.toLowerCase()} is a column of the data download (${DERIVED_COLUMNS.join(", ")})`,
        );
    });
  }

  /**
   * A question: where its options come from, its relation rules, its focus
   * and span fields, its texts; then it is available to the items after it.
   */
  private checkQuestion(
    item: ItemOf<"question">,
    itemPath: Path,
    loop: LoopContext | null,
    available: ReadonlySet<string>,
  ) {
    const variable = item.variable as RawVariable | undefined;
    this.checkOptionsFrom(variable, itemPath, loop);
    if (variable?.type === "relation" && Array.isArray(variable.rules))
      this.checkRelationRules(variable, itemPath, loop);
    if (variable?.type === "span" && item.name)
      this.spanVariables.set(item.name, {
        loop: loop?.name ?? null,
        values: new Set((variable.options ?? []).flatMap((o) => (typeof o?.value === "string" ? [o.value] : []))),
      });
    if (!loop && (item.variable as { focus?: unknown } | undefined)?.focus !== undefined) {
      this.issue([...itemPath, "variable", "focus"], "Focus only works for annotation questions");
    }
    if (loop) this.checkShownByLayouts(item, itemPath, loop);
    const texts = [
      { text: variable?.question, path: [...itemPath, "variable", "question"] },
      { text: (item as { instruction?: unknown }).instruction, path: [...itemPath, "instruction"] },
    ];
    for (const { text, path } of texts) {
      const ctx = { path, loop: loop?.name ?? null, available, snippets: loop?.snippets, self: item.name };
      this.checkTemplate(text, ctx, "text");
    }
    if (item.name) (loop ? this.loopAvailable : this.coderAvailable).add(item.name);
  }

  /** Options from data: a unit's list (in a loop), or an earlier span question of the loop. */
  private checkOptionsFrom(variable: RawVariable | undefined, itemPath: Path, loop: LoopContext | null): void {
    const from = variable?.optionsFrom?.from;
    if (typeof from !== "string" || !/^\$(unit|var)\./.test(from)) return;
    const { ns, name } = optionsSource(from);
    const path = [...itemPath, "variable", "optionsFrom", "from"];
    if (ns === "unit" && !loop) this.issue(path, `${from}: options from a unit are for annotation questions`);
    if (ns === "var") {
      const span = this.spanVariables.get(name);
      if (!span || span.loop !== (loop?.name ?? null))
        this.issue(path, `${from}: options come from a span question before this one in the same unit block`);
    }
  }

  /** A relation question's rules: they name span questions before it in the loop, their labels, and its own types. */
  private checkRelationRules(variable: RawVariable, itemPath: Path, loop: LoopContext | null): void {
    const types = new Set((variable.options ?? []).map((o) => o?.value));
    (variable.rules ?? []).forEach((rule, r) => {
      for (const end of ["from", "to"] as const) {
        const ref = rule?.[end]?.variable;
        const path = [...itemPath, "variable", "rules", r, end];
        if (!ref) continue;
        const span = this.spanVariables.get(ref);
        if (!span || span.loop !== (loop?.name ?? null)) {
          this.issue(
            [...path, "variable"],
            `A relation rule refers to '${ref}', which is not a span question before it in this unit block`,
          );
          continue;
        }
        for (const value of rule[end]?.values ?? [])
          if (!span.values.has(value)) this.issue([...path, "values"], `'${ref}' has no label '${value}'`);
      }
      for (const type of rule?.options ?? [])
        if (!types.has(type))
          this.issue(
            [...itemPath, "variable", "rules", r, "options"],
            `This relation question has no type '${String(type)}'`,
          );
    });
  }

  /** A question's answer type: chosen, and span and relation questions only in a unit loop. */
  private checkAnswerType(item: ItemOf<"question">, itemPath: Path, loop: LoopContext | null): void {
    if (!loop && (item.variable?.type === "span" || item.variable?.type === "relation")) {
      this.issue(
        [...itemPath, "variable", "type"],
        `Question '${item.name}' with answer type '${item.variable.type}' is about a unit: it goes in a unit block`,
      );
    } else if (item.variable?.type === "unspecified") {
      this.issue([...itemPath, "variable", "type"], `Question '${item.name}' has no answer type yet: choose one`);
    }
  }

  /** A unit loop: not nested, its settings and condition (on coder-level answers), and its items. */
  private checkUnitLoop(item: ItemOf<"unit_loop">, itemPath: Path, loop: LoopContext | null): void {
    if (loop) this.issue([...itemPath, "type"], "A unit block can't be inside another unit block");
    const context = this.checkLoop(item, itemPath, loopKey(item));
    // Whether coders get the loop: decided before it, on coder-level answers
    this.checkCondition((item as { condition?: Condition }).condition, {
      path: [...itemPath, "condition"],
      loop: null,
      available: this.coderAvailable,
    });
    // An empty block: the item schema says so
    if (!loop) {
      // Its Random groups are drawn when the unit is handed out: every item of the block can read them
      this.loopAvailable = new Set(context.experiments);
      this.walk(item.children, [...itemPath, "children"], context);
      this.loopAvailable = new Set();
    }
  }

  /**
   * A coder block: its condition (on earlier coder-level answers, not on its
   * own), and its items; an end item directly in it only with a condition
   * (else it ends every coder's session).
   */
  private checkCoderBlock(item: ItemOf<"coder_block">, itemPath: Path): void {
    this.checkCondition(item.condition, {
      path: [...itemPath, "condition"],
      loop: null,
      available: this.coderAvailable,
      inside: questionNames(item.children),
    });
    const children = Array.isArray(item.children) ? item.children : [];
    if (!item.condition)
      children.forEach((child, i) => {
        if ((child as RawItem | null)?.type === "end")
          this.issue(
            [...itemPath, "children", i, "type"],
            "“End here” goes in “Only for some coders”, or in a block with a condition (it ends the session only if a condition holds)",
          );
      });
    this.walk(children, [...itemPath, "children"], null);
  }

  /** A branch: its condition (not on its own questions), its items, and the items shown when it doesn't hold. */
  private checkBranch(
    item: ItemOf<"branch">,
    itemPath: Path,
    loop: LoopContext | null,
    available: ReadonlySet<string>,
  ): void {
    this.checkCondition(item.condition, {
      path: [...itemPath, "condition"],
      loop: loop?.name ?? null,
      available,
      snippets: loop?.snippets,
      inside: questionNames(item.children),
    });
    this.walk(item.children, [...itemPath, "children"], loop);
    // Else items: shown when the condition doesn't hold
    const otherwise = (item as { elseChildren?: unknown }).elseChildren;
    if (Array.isArray(otherwise)) this.walk(otherwise, [...itemPath, "elseChildren"], loop);
  }

  // ---- the whole design ------------------------------------------------------

  /** The study's normal end: its texts may use the coder-level answers. */
  private checkStudyEnd(): void {
    const studyIndex = this.items.findIndex((i) => (i as RawItem | null)?.type === "session");
    const studyEnd = studyIndex >= 0 ? (this.items[studyIndex] as { end?: EndTexts }).end : undefined;
    if (studyEnd) this.checkEndTexts(studyEnd, [studyIndex, "end"], null, this.coderAvailable);
  }

  /** Each unit loop's id is its own (results and coders' progress are kept by it). */
  private checkLoopIds(): void {
    const loopPaths = new Map<string, Path>();
    forEachItem<RawItem>(this.items, (it, path) => {
      if (it.type === "unit_loop") {
        const key = loopKey(it);
        if (key && loopPaths.has(key))
          this.issue([...path, "id"], `Another unit block has the id '${key}' too: give this one a new id`);
        else loopPaths.set(key, path);
      }
      if (!holdsCoderItems(it)) return "skip";
    });
  }
}

/** A `{{ }}` expression of a parsed template. */
type ExpressionSegment = Extract<ReturnType<typeof parseTemplate>["segments"][number], { type: "expression" }>;

/** The strings in a value that should be a list of them. */
const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter((f): f is string => typeof f === "string");

/** How a layout shows a focus id, for a message (unit fields as `$unit.x`, named blocks as `::: block`). */
const idHint = (id: string) =>
  id.startsWith("unit.") ? ` (as $${id})` : id.startsWith("var.") ? "" : ` (as a ::: block named '${id}')`;

/** A template's `from` stages and the conditions of its `if` blocks (with where each is), anywhere in it. */
function blockParts(nodes: TemplateNode[]): { stages: FromStage[]; conditions: { script: string; at: number }[] } {
  const stages: FromStage[] = [];
  const conditions: { script: string; at: number }[] = [];
  const walk = (list: TemplateNode[]) => {
    for (const node of list) {
      if (node.type === "if") {
        for (const b of node.branches) {
          if (b.script) conditions.push({ script: b.script, at: b.start });
          walk(b.body);
        }
      } else if (node.type === "from") {
        for (const stage of node.stages) {
          stages.push(stage);
          walk(stage.body);
        }
      } else if (node.type === "style" || node.type === "display") walk(node.body);
    }
  };
  walk(nodes);
  return { stages, conditions };
}

/** Every question in the tree (name -> type), and the key of the loop it is in (`unitLoops`; null: coder-level). */
export function collectQuestions(items: unknown): {
  questions: Map<string, AnyVariableType>;
  loopOf: Map<string, string | null>;
} {
  const questions = new Map<string, AnyVariableType>();
  const loopOf = new Map<string, string | null>();
  const walk = (list: unknown, loop: string | null) =>
    forEachItem<RawItem>(list, (item) => {
      if (holdsCoderItems(item)) return;
      if (item.type === "unit_loop") walk(item.children, loopKey(item));
      else if (item.name && "variable" in item && item.variable && !questions.has(item.name)) {
        questions.set(item.name, item.variable as AnyVariableType);
        loopOf.set(item.name, loop);
      }
      return "skip";
    });
  walk(items, null);
  return { questions, loopOf };
}

/** The names of the questions, experiments and end items in a list, also inside branches but not inside unit loops. */
function questionNames(list: unknown, into = new Set<string>()): Set<string> {
  forEachQuestion(list, [], (q) => q.name && into.add(q.name));
  return into;
}

/** Visits every item of a list, also inside branches but not inside unit loops (questions, experiments and end items). */
function forEachQuestion(
  list: unknown,
  path: Path,
  visit: (item: RawItem & { variable?: unknown }, path: Path) => void,
) {
  forEachItem<RawItem & { variable?: unknown }>(
    list,
    (child, at) => {
      if (holdsCoderItems(child)) return;
      if (child.type !== "unit_loop" && child.type !== "layout") visit(child, at);
      return "skip";
    },
    path,
  );
}

/** The typed blocks of a template (`::: text|markdown|html|image`), anywhere in it. */
function displayBlocks(source: string): DisplayNode[] {
  const found: DisplayNode[] = [];
  const walk = (nodes: TemplateNode[]) => {
    for (const node of nodes) {
      if (node.type === "if") node.branches.forEach((b) => walk(b.body));
      else if (node.type === "from") node.stages.forEach((st) => walk(st.body));
      else if (node.type === "style") walk(node.body);
      else if (node.type === "display") found.push(node);
    }
  };
  walk(parseTemplateBlocks(source).nodes);
  return found;
}

/** Why a URL parameter that is a coder detail can't be used in the design. */
const coderDetailProblem = (name: string) =>
  `URL parameter '${name}' is a coder detail: the design can't use it (make it a design variable in the URL parameters)`;

/** The names of the Random groups directly in a unit block's items. */
function unitExperiments(children: unknown): string[] {
  return (Array.isArray(children) ? (children as (RawItem | null)[]) : []).flatMap((item) =>
    item?.type === "experiment" && typeof item.name === "string" ? [item.name] : [],
  );
}
