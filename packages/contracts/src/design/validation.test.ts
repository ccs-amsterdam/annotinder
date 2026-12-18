import { describe, expect, it } from "vitest";
import {
  TopLevelItemSchema,
  type CoderItem,
  type TopLevelItem,
  type InLoopItem,
  type TopLevelQuestionItem,
  type InLoopQuestionItem,
} from "./item.js";
import { availableQuestions, semanticIssues, validateDesignItems } from "./validation.js";
import { DesignItemsSchema, DesignWriteSchema } from "./designVersion.js";
import type { Condition } from "./condition.js";
import { inBlocks } from "./testBlocks.js";

/** An item of a test design: a block, or a coder item (`inBlocks` puts those in coder blocks). */
type AnyItem = TopLevelItem | CoderItem;

const confirmVariable = { type: "confirm" as const, question: "Confirm?" };

/** A question usable at the top level and in loops; `variable` is unchecked test data. */
function questionVar(name: string, variable: object = confirmVariable): TopLevelQuestionItem & InLoopQuestionItem {
  return { type: "question", name, variable } as TopLevelQuestionItem & InLoopQuestionItem;
}
function unitLoop(
  name: string,
  children: InLoopItem[],
  template = "",
  snippets?: Record<string, string>,
  id = "loop_1",
): AnyItem {
  // A layout item first, when there is a template
  const layout: InLoopItem[] = template || snippets ? [{ type: "layout", template, snippets }] : [];
  return { type: "unit_loop", id, label: name, children: [...layout, ...children] };
}
function topBranch(name: string, children: CoderItem[], condition: Condition = { script: "true" }): CoderItem {
  return { type: "branch", label: name, condition, children };
}
function inLoopBranch(name: string, children: InLoopItem[], condition: Condition = { script: "true" }): InLoopItem {
  return { type: "branch", label: name, condition, children };
}
const select = (values: string[], extra: object = {}) => ({
  type: "nominal",
  question: "?",
  options: values.map((value) => ({ value })),
  ...extra,
});
const messages = (items: unknown[]) => validateDesignItems(inBlocks(items)).map((i) => i.message);

describe("validateDesignItems", () => {
  it("accepts a minimal valid tree codebook", () => {
    const items: AnyItem[] = [unitLoop("loop", [questionVar("q1")])];
    expect(validateDesignItems(inBlocks(items))).toEqual([]);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).not.toThrow();
  });

  it("saves questions without an answer type, but reports them", () => {
    const items = [
      questionVar("age", { type: "unspecified" }),
      unitLoop("loop", [questionVar("topic", { type: "unspecified" })]),
    ];
    // A valid shape (a draft can be saved); not publishable
    expect(TopLevelItemSchema.array().safeParse(inBlocks(items)).success).toBe(true);
    expect(DesignItemsSchema.safeParse(inBlocks(items)).success).toBe(false);
    expect(messages(items)).toEqual([
      "Question 'age' has no answer type yet: choose one",
      "Question 'topic' has no answer type yet: choose one",
    ]);
  });

  it("checks a loop's units: a part, test units placed, and the checks on practice and check units", () => {
    const loop = (units: object) => [
      {
        type: "unit_loop",
        id: "loop_1",
        label: "loop",
        units,
        children: [{ type: "layout", template: "" }, questionVar("q1", select(["a", "b"]))],
      },
    ];
    expect(messages(loop({}))).toEqual([]);
    expect(messages(loop({ part: "post", coding: false, overlap: "ignore", practice: "before" }))).toEqual([]);
    expect(messages(loop({ overlap: "first" }))).toEqual([expect.stringContaining("Invalid option")]);
    expect(messages(loop({ part: "a;b" }))).toEqual([expect.stringContaining("no ; or #")]);
    expect(messages(loop({ mode: "all" }))).toEqual(['Unrecognized key: "mode"']);
    // Branches are gone: a list of settings is not a loop's units
    expect(DesignItemsSchema.safeParse(inBlocks(loop([{}] as unknown as object))).success).toBe(false);
  });

  it("checks experiments: outside loops, a design variable that selects no units", () => {
    const random = (extra: object, name = "set") => ({
      type: "experiment",
      name,
      variable: { type: "experiment", draw: "balanced", ...extra },
    });
    const loop = unitLoop("loop", [questionVar("q1")]);
    expect(messages([random({ options: [{ value: "a" }] }), loop])).toEqual([]);
    expect(messages([random({})])).toEqual(["List the groups"]);
    expect(messages([random({ selectsUnits: true, options: [{ value: "a" }] })])).toEqual([
      'Unrecognized key: "selectsUnits"',
    ]);
    expect(messages([random({ options: [{ value: "a", units: "a" }] })])).toEqual(['Unrecognized key: "units"']);
    // Usable as $var.<name> after it
    const after = { ...loop, condition: { script: `$var.set.is("a")` } };
    expect(messages([random({ options: [{ value: "a" }, { value: "b" }] }), after])).toEqual([]);
    expect(messages([after, random({ options: [{ value: "a" }] })])).toEqual([
      "$var.set.is: 'set' is asked after this point",
    ]);
  });

  it("checks Random groups in a unit block: directly in it, at random, no URL parameter; read in the whole block", () => {
    const random = (variable: object, name = "arm") => ({
      type: "experiment",
      name,
      variable: { type: "experiment", draw: "random", options: [{ value: "a" }, { value: "b" }], ...variable },
    });
    const layout = { type: "layout", template: "{$var.arm.value}" };
    const loop = (children: object[]) => unitLoop("loop", children as InLoopItem[]);
    expect(messages([loop([layout, questionVar("q1"), random({ options: [{ value: "a", weight: 2 }] })])])).toEqual([]);
    expect(messages([loop([questionVar("q1"), random({ draw: "balanced" })])])).toEqual([
      "Random groups 'arm' in a unit block are drawn at random for each unit: not balanced",
    ]);
    const session = { type: "session", urlParams: [{ name: "p", values: [{ value: "a" }, { value: "b" }] }] };
    expect(messages([session, loop([questionVar("q1"), random({ param: "p" })])])).toEqual([
      "Random groups 'arm' in a unit block are drawn for each unit: no URL parameter",
    ]);
    const inBranch = { type: "branch", condition: { script: "true" }, children: [random({})] };
    expect(messages([loop([questionVar("q1"), inBranch])])).toEqual([
      "Random groups 'arm' go directly in the unit block, not in “If/else branch”",
    ]);
    // Not outside its block
    const after = { ...loop([questionVar("q2")]), id: "loop_2", condition: { script: `$var.arm.is("a")` } };
    expect(messages([loop([questionVar("q1"), random({})]), after])).not.toEqual([]);
  });

  it("checks references to a coder's groups: $coder.groups.<set> with .value, .label, .is or .isAny", () => {
    const loop = (script: string, template = "") => ({
      ...unitLoop("loop", [questionVar("q1")]),
      condition: { script },
      children: [{ type: "layout", template }, questionVar("q1")],
    });
    expect(messages([loop('$coder.groups.framing.is("gain")', "{{$coder.groups.framing.label}}")])).toEqual([]);
    expect(messages([loop('$coder.groups.framing.isAny("a", "b") && $coder.groups.topic.value === "x"')])).toEqual([]);
    expect(messages([loop('$coder.groups.framing.has("a")')])).toEqual([
      expect.stringContaining('"framing" is a group set, which does not support "has"'),
    ]);
    expect(messages([loop("$coder.framing")])).toEqual(["$coder has only groups: $coder.groups.<group set>.value"]);
    expect(messages([loop("$coder.groups.framing")])).toEqual([
      expect.stringContaining("$coder.groups.framing needs a property: .value, .label"),
    ]);
  });

  it("checks a condition from a URL parameter: declared, its values the conditions", () => {
    const experiment = (variable: object) => ({
      type: "experiment",
      name: "arm",
      variable: { type: "experiment", draw: "balanced", param: "arm_param", ...variable },
    });
    const study = (values?: string[]) => ({
      type: "session",
      urlParams: [{ name: "arm_param", ...(values ? { values: values.map((value) => ({ value })) } : {}) }],
    });
    const ab = { options: [{ value: "a" }, { value: "b" }] };
    expect(messages([study(["a", "b"]), experiment(ab)])).toEqual([]);
    expect(messages([experiment(ab)])).toEqual([
      "Random groups 'arm': no URL parameter 'arm_param' (declare it in the Study entry)",
    ]);
    expect(messages([study(), experiment(ab)])).toEqual([
      "Random groups 'arm': list the values of URL parameter 'arm_param' (its values are the groups)",
    ]);
    expect(messages([study(["a", "c"]), experiment(ab)])).toEqual([
      "Random groups 'arm': the values of URL parameter 'arm_param' must be its conditions (not a condition: c) (not a value: b)",
    ]);
    // Any experiment can take its condition from a URL parameter
    expect(
      messages([
        study(["a", "b"]),
        { type: "experiment", name: "x", variable: { type: "experiment", draw: "random", param: "arm_param", ...ab } },
      ]),
    ).toEqual([]);
  });
});

describe("the Session item", () => {
  const session = (extra: object) => ({ type: "session", ...extra });
  const q = questionVar("q1");

  it("has nothing about who codes: that is the study's", () => {
    expect(DesignWriteSchema.safeParse({ items: [], session: { invite: { mode: "coders" } } }).success).toBe(false);
  });

  it("has the built-in $session names only; its URL parameters are design variables", () => {
    const text = (question: string) => ({ type: "question", name: "q", variable: { type: "confirm", question } });
    const builtIn = text(
      "Hi $session.source, $session.coder, $session.coder_name, $session.participant_id, $session.email, $session.pseudo_id",
    );
    expect(messages([builtIn])).toEqual([]);
    const channel = session({ urlParams: [{ name: "channel", values: [{ value: "tv", label: "TV" }] }] });
    expect(messages([channel, text("From $var.channel.label ($var.channel.value)")])).toEqual([]);
    expect(messages([channel, text("$session.channel")])).toEqual([
      "$session.channel: URL parameter 'channel' is a design variable: $var.channel.value",
    ]);
    expect(messages([text("$session.group")])).toEqual([
      "$session.group: $session has only coder, coder_name, participant_id, email, pseudo_id, source",
    ]);
    const condition = {
      type: "coder_block",
      condition: { script: '$var.channel.is("tv")' },
      children: [questionVar("q2")],
    };
    expect(messages([channel, condition])).toEqual([]);
    expect(messages([channel, { ...condition, condition: { script: '$var.channel.is("radio")' } }])).toEqual([
      expect.stringContaining("radio"),
    ]);
  });

  it("has URL parameters named unlike any item", () => {
    const channel = session({ urlParams: [{ name: "channel" }] });
    expect(messages([channel, questionVar("channel")])).toEqual(["Duplicate name 'channel'"]);
    expect(messages([channel, questionVar("Channel")])).toEqual([
      "The names 'channel' and 'Channel' differ only in capitals: give one another name",
    ]);
  });

  it("has URL parameters only in a crowd's study", () => {
    const items = inBlocks([session({ urlParams: [{ name: "wave" }] })]);
    const of = (kind: "team" | "crowd") => validateDesignItems(items, { kind }).map((i) => i.message);
    expect(of("crowd")).toEqual([]);
    expect(of("team")).toEqual(["A team's study has no URL parameters (only a crowd's links carry them): remove them"]);
  });

  it("has URL parameters that are coder details: not usable in the design", () => {
    const detail = session({
      urlParams: [{ name: "age", coderDetail: { personalData: true }, values: [{ value: "18-30" }] }, { name: "wave" }],
    });
    const problem =
      "URL parameter 'age' is a coder detail: the design can't use it (make it a design variable in the URL parameters)";
    const text = {
      type: "question",
      name: "q",
      variable: { type: "confirm", question: "$session.age $var.age.value $var.wave.value" },
    };
    expect(messages([detail, text])).toEqual([`$session.age: ${problem}`, `$var.age.value: ${problem}`]);
    const groups = {
      type: "experiment",
      name: "arm",
      variable: {
        type: "experiment",
        draw: "balanced",
        param: "age",
        options: [{ value: "18-30" }],
        stratify: ["age"],
      },
    };
    expect(messages([detail, groups])).toEqual([`Random groups 'arm': ${problem}`, `Random groups 'arm': ${problem}`]);
  });

  it("comes first, once; its URL parameters are named once, not built in, with one key each", () => {
    expect(messages([q, session({})])).toEqual(["The Session item comes first in the design, at the top"]);
    expect(messages([session({}), session({})])).toEqual(expect.arrayContaining(["A design has one Session item"]));
    expect(messages([session({ urlParams: [{ name: "a" }, { name: "a", param: "b" }] })])).toEqual([
      "Two URL parameters are named 'a'",
    ]);
    expect(messages([session({ urlParams: [{ name: "a" }, { name: "b", param: "a" }] })])).toEqual([
      "Two URL parameters use the key 'a'",
    ]);
    const panel = { participantParam: { param: "PID" } };
    expect(
      validateDesignItems(inBlocks([session({ urlParams: [{ name: "a", param: "PID" }] })]), panel).map(
        (i) => i.message,
      ),
    ).toEqual(["'PID' is the link's participant id (in Settings): use another key"]);
    // The keys of the coder link itself (/code/<study>?link=...&continue=...&login=...)
    expect(messages([session({ urlParams: [{ name: "link" }, { name: "a", param: "continue" }] })])).toEqual([
      "'link' is part of every study link (link, continue, login): use another key",
      "'continue' is part of every study link (link, continue, login): use another key",
    ]);
    expect(messages([session({ urlParams: [{ name: "source" }] })])).toContain(
      "coder, coder_name, participant_id, email, pseudo_id, source are built in: choose another name",
    );
    expect(messages([session({ urlParams: [{ name: "x", values: [{ value: "a" }], default: "b" }] })])).toEqual([
      "The default 'b' is not one of the values",
    ]);
    expect(messages([session({ urlParams: [{ name: "x", values: [{ value: "a" }], pattern: "a" }] })])).toEqual([
      "Give values or a pattern, not both",
    ]);
  });

  it("a loop shows a part of the coder's units", () => {
    const loop = { type: "unit_loop", id: "loop_1", units: { part: "pre" }, children: [questionVar("q1")] };
    expect(messages([session({}), loop])).toEqual([]);
    expect(messages([session({}), { ...loop, units: { divide: {} } }])).toEqual(['Unrecognized key: "divide"']);
  });
});

describe("validateDesignItems (more)", () => {
  it("allows questions and condition items outside a unit_loop", () => {
    const items: AnyItem[] = [
      questionVar("consent"),
      topBranch("gate", [questionVar("followup")]),
      unitLoop("loop", [questionVar("q1")]),
    ];
    expect(validateDesignItems(inBlocks(items))).toEqual([]);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).not.toThrow();
  });

  it("allows questions both inside and outside a unit_loop", () => {
    const items: AnyItem[] = [
      questionVar("consent", confirmVariable),
      unitLoop(
        "loop",
        [
          questionVar("sentiment", confirmVariable),
          questionVar("spans", {
            type: "span",
            question: "Highlight spans",
            fields: ["text"],
            options: [{ value: "tag" }],
          }),
        ],
        "$unit.text",
      ),
    ];
    expect(validateDesignItems(inBlocks(items))).toEqual([]);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).not.toThrow();
  });

  it("rejects span question outside a unit_loop", () => {
    const items: AnyItem[] = [
      questionVar("bad_span", {
        type: "span",
        question: "Bad",
        fields: ["text"],
        options: [{ value: "tag" }],
      }),
      unitLoop("loop", [questionVar("q1")]),
    ];
    const issues = validateDesignItems(inBlocks(items));
    expect(issues.some((i) => i.message.includes("is about a unit: it goes in a unit block"))).toBe(true);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).toThrow();
  });

  it("allows condition items nested inside a unit_loop", () => {
    const items: AnyItem[] = [unitLoop("loop", [inLoopBranch("gate", [questionVar("q1")])])];
    expect(validateDesignItems(inBlocks(items))).toEqual([]);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).not.toThrow();
  });

  it("rejects duplicate names across the entire tree", () => {
    const items: AnyItem[] = [questionVar("dup_name"), unitLoop("loop", [questionVar("dup_name")])];
    const issues = validateDesignItems(inBlocks(items));
    expect(issues.some((i) => i.message.includes("Duplicate name 'dup_name'"))).toBe(true);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).toThrow();
  });

  it("rejects a unit_loop with no children via schema", () => {
    const items = [
      {
        type: "unit_loop",
        id: "loop_1",
        label: "empty_loop",
        children: [],
      },
    ];
    expect(() => DesignItemsSchema.parse(inBlocks(items))).toThrow();
  });

  it("rejects nested unit_loops via schema", () => {
    const items = [
      {
        type: "unit_loop",
        id: "loop_1",
        label: "outer",
        children: [
          { type: "layout", template: "" },
          {
            type: "unit_loop",
            id: "loop_2",
            label: "inner",
            children: [{ type: "layout", template: "" }, questionVar("q1")],
          },
        ],
      },
    ];
    expect(() => DesignItemsSchema.parse(inBlocks(items))).toThrow();
  });

  it("detects empty and invalid names via validateDesignItems", () => {
    const emptyNameItems: AnyItem[] = [questionVar("")];
    const emptyIssues = validateDesignItems(inBlocks(emptyNameItems));
    expect(emptyIssues.some((i) => i.message.includes("cannot be empty"))).toBe(true);

    const invalidNameItems: AnyItem[] = [questionVar("invalid name with spaces!")];
    const invalidIssues = validateDesignItems(inBlocks(invalidNameItems));
    expect(invalidIssues.some((i) => i.message.includes("a name starts with a letter"))).toBe(true);
  });
});

describe("reference validation", () => {
  const role = questionVar("role", select(["student", "researcher"]));
  const topics = questionVar("topics", select(["a", "b"], { multiple: true }));
  const edu = questionVar("edu", {
    type: "ordinal",
    question: "?",
    options: [{ value: 1 }, { value: 2 }, { value: 3 }],
  });
  const age = questionVar("age", { type: "numeric", question: "?", min: 0, max: 120 });
  const interest = questionVar("interest", {
    type: "scale",
    question: "?",
    options: [{ value: 1 }, { value: 5 }],
    items: [{ name: "tech" }],
  });

  it("accepts references to earlier questions, in conditions, scripts and texts", () => {
    const items = [
      role,
      topics,
      interest,
      topBranch(
        "c1",
        [
          questionVar("why", {
            ...confirmVariable,
            question: "You are a $var.role.label. Topics: {{ $var.topics.labels.join(' ') }}",
          }),
        ],
        {
          script: `$var.role.is("student") || $var.topics.hasAny("a", "b") || $var.interest.items.tech.gte(5)`,
        },
      ),
      unitLoop(
        "loop",
        [
          questionVar("rel", select(["yes", "no"], { question: "Is [[subject]] in **$unit.headline**?" })),
          inLoopBranch("c2", [questionVar("q2")], {
            script: "$var.rel.value === 'yes' && $var.why.answered && $unit.n > 3",
          }),
          questionVar("q3", { ...confirmVariable, question: "{{ $var.q2.answered ? 'again' : '' }}" }),
        ],
        "# $unit.headline\n\n[[subject]]\n\n{{ $var.role.value }}",
        { subject: "politics" },
      ),
    ];
    expect(validateDesignItems(inBlocks(items))).toEqual([]);
  });

  it("rejects unknown $names in scripts, once, but not $ in text", () => {
    expect(
      messages([age, questionVar("q", { ...confirmVariable, question: "Costs $5. {{ $sesion.x + $var.age.foo }}" })]),
    ).toEqual([
      "$sesion is unknown: values are $var, $unit, $session and $coder",
      "$var.age.foo: unknown property; use .value, .label, .values, .labels, .texts, .special, .answered, .items or a method",
    ]);
    expect(messages([topBranch("c", [questionVar("q")], { script: "$vars.age > 1 && '$x' !== ''" })])).toEqual([
      "$vars is unknown: values are $var, $unit, $session and $coder",
    ]);
  });

  it("rejects forward references, self references and refs into a condition's own children", () => {
    expect(
      messages([topBranch("c", [questionVar("q")], { script: "$var.later.answered" }), role, questionVar("later")]),
    ).toEqual(["$var.later.answered: 'later' is asked after this point"]);
    expect(messages([questionVar("q", { ...confirmVariable, question: "{{ $var.q.answered }}" })])).toEqual([
      "$var.q.answered: a question can't refer to itself",
    ]);
    expect(messages([topBranch("c", [questionVar("inner")], { script: "$var.inner.answered" })])).toEqual([
      "$var.inner.answered: 'inner' is inside this condition",
    ]);
  });

  it("rejects refs into another loop, and $unit and snippets outside a loop", () => {
    const items = [
      unitLoop("a", [questionVar("qa")]),
      unitLoop("b", [inLoopBranch("c", [questionVar("qb")], { script: "$var.qa.answered" })], "", undefined, "loop_2"),
      questionVar("after", { ...confirmVariable, question: "$unit.headline and [[x]]" }),
    ];
    expect(messages(items)).toEqual([
      "$var.qa.answered: 'qa' belongs to another unit block (a)",
      "Snippets ([[name]]) can only be used in How the unit looks and the texts of annotation questions",
      "$unit.headline can only be used in unit blocks",
    ]);
    expect(messages([unitLoop("l", [questionVar("q")], "[[nope]]")])).toEqual([
      "[[nope]]: there is no snippet 'nope' in How the unit looks",
    ]);
  });

  it("checks that the property or method fits the question type", () => {
    const check = (script: string) =>
      messages([
        role,
        topics,
        interest,
        questionVar("c", confirmVariable),
        topBranch("x", [questionVar("q")], { script }),
      ]);
    expect(check("$var.role.texts")).toEqual([
      `$var.role.texts: "role" is a nominal question, which has no .texts; use .value, .label or .answered`,
    ]);
    expect(check("$var.interest.value")).toEqual([
      `$var.interest.value: "interest" is a scale, which has no .value; use .values, .items.<item> or .answered`,
    ]);
    expect(check("$var.interest.items.food.value")).toEqual([
      "$var.interest.items.food.value: 'food' is not an item of 'interest'",
    ]);
    expect(check("$var.c.value")).toEqual([
      `$var.c.value: "c" is a confirm question, which has no .value; use .answered`,
    ]);
    expect(check("$var.topics.is('a')")).toEqual([
      `"topics" is a nominal question with multiple answers, which does not support "is"; use "has", "has any of", "has all of" or "count"`,
    ]);
    expect(check("$var[name].value")).toEqual([
      "Names after $var must be literal ($var.name), not computed ($var[...])",
    ]);
    expect(check("Object.keys($var)")).toEqual(["$var must be followed by a name ($var.name)"]);
  });

  it("checks the arguments of helpers in simple conditions", () => {
    const check = (script: string) =>
      messages([role, topics, edu, age, interest, topBranch("x", [questionVar("q")], { script })]);
    expect(check(`$var.role.isAny("student", "prof")`)).toEqual([
      `"prof" is not an answer option of "role" ("student", "researcher")`,
    ]);
    expect(check(`$var.edu.gte("2")`)).toEqual([`"2" is not an answer option of "edu" (1, 2, 3)`]);
    expect(check(`$var.edu.gte(4)`)).toEqual([`4 is not an answer option of "edu" (1, 2, 3)`]);
    // Numeric codes: `is(2)` for the value "2" (but not "02")
    const codes = questionVar("codes", select(["1", "2"]));
    const checkCodes = (script: string) => messages([codes, topBranch("x", [questionVar("q")], { script })]);
    expect(checkCodes(`$var.codes.is(2)`)).toEqual([]);
    expect(checkCodes(`$var.codes.isAny(1, "2")`)).toEqual([]);
    expect(checkCodes(`$var.codes.is(3)`)).toEqual([`3 is not an answer option of "codes" ("1", "2")`]);
    expect(check(`$var.age.between(18)`)).toEqual([`"between" needs 2 values`]);
    expect(check(`$var.age.gt(200)`)).toEqual([`200 is outside the range of "age" (0 to 120)`]);
    expect(check(`$var.topics.hasAll()`)).toEqual([`"has all of" needs at least 1 value`]);
    expect(check(`$var.interest.items.tech.is(3)`)).toEqual([`3 is not an answer option of "interest › tech" (1, 5)`]);
    expect(check(`$var.topics.count() > 1 && $var.age.between(18, 65)`)).toEqual([]);
    // Advanced scripts: references are checked, values not.
    expect(check(`$var.role.is("prof") || $unit.x`)).toEqual(["$unit.x can only be used in unit blocks"]);
  });

  it("flags unknown properties", () => {
    expect(messages([role, topBranch("x", [questionVar("q")], { script: "$var.role.code === 'a'" })])).toEqual([
      "$var.role.code: unknown property; use .value, .label, .values, .labels, .texts, .special, .answered, .items or a method",
    ]);
  });

  it("requires span fields to be unit fields the layout shows as plain text", () => {
    const span = (...fields: string[]) =>
      questionVar("s", { type: "span", question: "?", fields, options: [{ value: "x" }] });
    expect(messages([unitLoop("l", [span("text")], "$unit.text::markdown")])).toEqual([
      "Span question 's' selects text in the unit field 'text', but How the unit looks doesn't show it as plain text ($unit.text)",
    ]);
    expect(messages([unitLoop("l", [span("headline", "text")], "# $unit.headline\n\n{{$unit.text}}")])).toEqual([]);
    // A text block isn't a unit field: its text isn't kept as it was shown
    expect(
      messages([unitLoop("l", [span("summary")], "::: text summary\n{{ $unit.text.slice(0, 100) }}\n:::")]),
    ).toEqual([
      "Span question 's' selects text in the unit field 'summary', but How the unit looks doesn't show it as plain text ($unit.summary)",
    ]);
  });

  it("checks typed blocks: no suffixes inside, no nesting, unique names; and suffixes outside {{ }}", () => {
    const loop = (template: string) => [unitLoop("l", [questionVar("q")], template)];
    expect(
      messages(loop("::: markdown intro\nHi **$unit.name**\n:::\n::: html\n<b>{{ $unit.n * 2 }}</b>\n:::")),
    ).toEqual([]);
    expect(messages(loop("::: markdown\n$unit.photo::image\n:::"))).toEqual([
      "Inside a ::: markdown block values are put in as they are: leave out ::image",
    ]);
    expect(messages(loop("::: markdown\n::: html\nx\n:::\n:::"))).toEqual([
      "A ::: html block can't be inside a ::: markdown block",
    ]);
    expect(messages(loop("::: text a\nx\n:::\n::: text a\ny\n:::"))).toEqual([
      "Two blocks are named 'a': names must be unique",
    ]);
    expect(messages(loop("{{ $unit.text::markdown }}"))).toEqual([
      expect.stringContaining("A suffix goes after the }}"),
    ]);
    // Styles are markdown: only in a markdown block
    expect(messages(loop("::: markdown\n:::: style color: red\nx\n::::\n:::"))).toEqual([]);
    expect(messages(loop("::: text t\n:::: style color: red\nx\n::::\n:::"))).toEqual([
      "A ::: style block can't be inside a ::: text block (it can be inside ::: markdown)",
    ]);
  });

  it("checks templates with their snippets put in: anywhere, without suffix, not including themselves", () => {
    const group = questionVar("group", select(["a", "b"]));
    const loop = (template: string, snippets: Record<string, string>) => [
      group,
      unitLoop("l", [questionVar("q")], template, snippets),
    ];
    expect(
      messages(loop("[[banner]]\n\n$unit.text", { banner: "::: style color: blue\n> **Hi** $unit.headline\n:::" })),
    ).toEqual([]);
    expect(
      messages(loop("::: if [[cond]]\nx\n:::\n{{ [[n]] + 1 }}", { cond: "$var.group.is('a')", n: "$unit.n" })),
    ).toEqual([]);
    expect(messages(loop("[[banner]]", { banner: "::: if $var.group.is('c')\nx\n:::" }))).toEqual([
      expect.stringContaining('"c"'),
    ]);
    expect(messages(loop("[[banner]]::markdown", { banner: "x" }))).toEqual([
      "[[banner]]::markdown: a snippet takes no suffix (it is pasted into the template as it is)",
    ]);
    expect(messages(loop("[[banner]]", { banner: "[[inner]]", inner: "[[banner]]" }))).toEqual([
      "[[banner]]: the snippet includes itself (banner → inner → banner)",
    ]);
    // Not in condition items (their scripts aren't the layout's text) or end items (shown outside the layout)
    const withSnippet = (child: InLoopItem) => [
      group,
      unitLoop("l", [questionVar("q"), child], "x", { cond: "$var.group.is('a')" }),
    ];
    expect(messages(withSnippet(inLoopBranch("c", [questionVar("r")], { script: "[[cond]]" })))).toEqual([
      expect.stringContaining("Snippets ([[name]]) can only be used"),
    ]);
    expect(
      messages(
        withSnippet(
          inLoopBranch("c", [{ type: "end", name: "e", outcome: "complete", message: "[[cond]]" } as InLoopItem]),
        ),
      ),
    ).toEqual([expect.stringContaining("Snippets ([[name]]) can only be used")]);
  });

  it("checks a question's focus: ids the layout shows, only in a loop", () => {
    const q = (...focus: string[]) => questionVar("q", { ...confirmVariable, focus });
    expect(
      messages([unitLoop("l", [q("unit.text", "unit.headline")], "# $unit.headline\n\n$unit.text::markdown")]),
    ).toEqual([]);
    expect(messages([unitLoop("l", [q("intro")], "::: markdown intro\nhi\n:::")])).toEqual([]);
    expect(messages([unitLoop("l", [q("unit.body")], "$unit.text")])).toEqual([
      "'unit.body' is not shown in How the unit looks (as $unit.body)",
    ]);
    expect(messages([q("unit.text")])).toEqual(["Focus only works for annotation questions"]);
  });

  it("checks blocks: conditions, from stages (which make earlier loop answers available) and their structure", () => {
    const group = questionVar("group", select(["a", "b"]));
    const loop = (template: string) => [
      group,
      unitLoop("l", [questionVar("sentiment", select(["pos", "neg"])), questionVar("topics")], template),
    ];
    const ok =
      "::: if $var.group.is('a')\n$unit.text\n::: else\nB\n:::\n::: from topics\nYou said $var.sentiment.label\n:::";
    expect(messages(loop(ok))).toEqual([]);
    expect(messages(loop("You said $var.sentiment.label"))).toEqual([
      "$var.sentiment.label: 'sentiment' is answered in this unit block; use it inside ::: from topics",
    ]);
    expect(messages(loop("::: from sentiment\n$var.sentiment.label\n:::"))).toEqual([
      "$var.sentiment.label: 'sentiment' is answered in this unit block; use it inside ::: from topics",
    ]);
    expect(messages(loop("::: from nope\nx\n:::"))).toEqual([
      "::: from nope: 'nope' is not a question of this unit block",
    ]);
    expect(messages(loop("::: if $var.group.is('c')\nx\n:::"))).toEqual([expect.stringContaining('"c"')]);
    expect(messages(loop("::: if $var.group.is('a')\nx"))).toEqual(["::: if is not closed (end it with :::)"]);
    expect(messages([group, questionVar("q", { ...confirmVariable, question: "::: from group\nx\n:::" })])).toEqual([
      "::: from only works in How the unit looks",
    ]);
  });
});

describe("branches", () => {
  it("blocks at the top level: coder blocks and unit loops; end items only in “If/else branch”", () => {
    const q = questionVar("q1");
    const loop = unitLoop("loop", [questionVar("u1")]);
    const end = { type: "end", name: "stop", outcome: "screenout" };
    const block = (children: unknown[], extra: object = {}) => ({ type: "coder_block", children, ...extra });
    expect(validateDesignItems([block([q]), loop])).toEqual([]);
    expect(validateDesignItems([q, loop]).map((i) => i.message)).toEqual([
      "Unknown type 'question': use session, coder_block or unit_loop",
    ]);
    expect(validateDesignItems([block([])]).map((i) => i.message)).toEqual([
      "This coder block is empty: add a survey question or Random groups to it, or delete it",
    ]);
    // An empty block or “If/else branch”: one issue each
    expect(validateDesignItems([unitLoop("loop", [])]).map((i) => i.message)).toEqual([
      "This unit block is empty: add a question to it, or delete it",
    ]);
    const emptyBranch = { type: "branch", condition: { script: "true" }, children: [] };
    expect(validateDesignItems([block([emptyBranch])]).map((i) => i.message)).toEqual([
      "“If/else branch” is empty: add an item to it, or delete it",
    ]);
    const directly = "“End here” goes inside “If/else branch”: directly in a block it ends every coder's session";
    expect(validateDesignItems([block([q, end])]).map((i) => i.message)).toEqual([directly]);
    // Also in a block with a condition, and in a unit block
    expect(
      validateDesignItems([block([q]), block([end], { condition: { script: "$var.q1.answered" } })]).map(
        (i) => i.message,
      ),
    ).toEqual([directly]);
    expect(
      validateDesignItems([unitLoop("loop", [questionVar("u1"), end as InLoopItem])]).map((i) => i.message),
    ).toEqual([directly]);
    expect(
      validateDesignItems([block([q, { type: "branch", condition: { script: "$var.q1.answered" }, children: [end] }])]),
    ).toEqual([]);
    // A block's condition: on answers before it, not its own
    expect(
      validateDesignItems([block([q], { condition: { script: "$var.q1.answered" } })]).map((i) => i.message),
    ).toEqual(["$var.q1.answered: 'q1' is inside this condition"]);
    // A condition is required; the label is optional
    const always = { script: "true" };
    expect(
      validateDesignItems(inBlocks([{ type: "branch", label: "Intro", condition: always, children: [q] }])),
    ).toEqual([]);
    expect(
      validateDesignItems(inBlocks([{ type: "branch", label: "Intro", children: [q] }])).map((i) => i.message),
    ).toEqual(["“If/else branch” needs a condition: who gets its items"]);
    expect(validateDesignItems(inBlocks([{ type: "branch", condition: { script: "" }, children: [q] }]))).toMatchObject(
      [{ path: [0, "children", 0, "condition", "script"], message: "The script is empty" }],
    );
    expect(DesignItemsSchema.safeParse(inBlocks([{ type: "branch", children: [q] }])).success).toBe(false);
    const unitQuestionsInside =
      "A unit block is a block of its own: not inside a coder block or “If/else branch” (give the unit block a condition instead)";
    expect(
      semanticIssues(inBlocks([{ type: "branch", condition: always, children: [loop] }])).map((i) => i.message),
    ).toEqual([unitQuestionsInside]);
    expect(semanticIssues([block([q, loop])]).map((i) => i.message)).toEqual([unitQuestionsInside]);
    expect(semanticIssues([block([block([q])])]).map((i) => i.message)).toEqual([
      "A coder block goes at the top level, not inside another item",
    ]);
    // A loop's condition: on coder-level answers before it, never $unit
    expect(validateDesignItems(inBlocks([q, { ...loop, condition: { script: "$var.q1.answered" } }]))).toEqual([]);
    expect(
      validateDesignItems(inBlocks([q, { ...loop, condition: { script: "$unit.text == 'a'" } }])).length,
    ).toBeGreaterThan(0);
  });

  it("else items: shown when the condition doesn't hold", () => {
    const q = questionVar("q1", select(["a", "b"]));
    const ifA = { type: "branch", condition: { script: `$var.q1.is("a")` }, children: [questionVar("x")] };
    expect(validateDesignItems(inBlocks([q, { ...ifA, elseChildren: [questionVar("y")] }]))).toEqual([]);
    // Their names are checked like any other
    expect(
      validateDesignItems(inBlocks([q, { ...ifA, elseChildren: [questionVar("x")] }])).map((i) => i.message),
    ).toEqual(["Duplicate name 'x'"]);
    // Empty: an otherwise part with no items yet (the editor shows it)
    expect(validateDesignItems(inBlocks([q, { ...ifA, elseChildren: [] }]))).toEqual([]);
  });
});

describe("question types", () => {
  const parse = (variable: object) => DesignItemsSchema.safeParse(inBlocks([questionVar("q", variable)]));
  // What the editor shows (validateDesignItems), checked against the schema.
  const errorsOf = (variable: object) => {
    const messages = validateDesignItems(inBlocks([questionVar("q", variable)])).map((i) => i.message);
    expect(parse(variable).success).toBe(messages.length === 0);
    return messages;
  };

  it("types option values by level", () => {
    expect(errorsOf(select(["a", "b"]))).toEqual([]);
    expect(errorsOf({ type: "nominal", question: "?", options: [{ value: 1 }] })).toEqual([
      "Nominal values are text (numbers rising in order: use an ordinal question)",
    ]);
    expect(errorsOf(select(["a", "a"]))).toEqual(["Duplicate value 'a'"]);
    expect(errorsOf(select([" a"]))).toEqual(["' a' has spaces around it"]);
    expect(errorsOf({ type: "ordinal", question: "?", options: [{ value: 1 }, { value: 3 }] })).toEqual([]);
    expect(errorsOf({ type: "ordinal", question: "?", options: [{ value: 2 }, { value: 1 }] })).toEqual([
      "Ordinal values must rise in the order of the options (1 after 2)",
    ]);
  });

  it("takes 2 or 3 swipe options", () => {
    const swipe = (n: number) => ({
      type: "swipe",
      question: "?",
      options: ["l", "r", "u", "x"].slice(0, n).map((value) => ({ value })),
    });
    expect(errorsOf(swipe(1))).toEqual(["Swiping needs 2 or 3 options (left, right, up)"]);
    expect(errorsOf(swipe(3))).toEqual([]);
    expect(errorsOf(swipe(4))).toEqual(["Swiping takes at most 3 options (left, right, up)"]);
  });

  it("checks numeric ranges and scales", () => {
    expect(errorsOf({ type: "numeric", question: "?", min: 0, max: 10, layout: "buttons" })).toEqual([]);
    expect(errorsOf({ type: "numeric", question: "?", min: 0, layout: "slider" })).toEqual([
      "Layout slider needs both min and max",
    ]);
    expect(errorsOf({ type: "scale", question: "?", items: [], options: [{ value: 1 }] })).toEqual([
      "A scale needs at least one item",
    ]);
  });
});

describe("end items", () => {
  const end = (extra: object = {}) => ({ type: "end", name: "stop", outcome: "screenout", ...extra });

  it("can end the session inside a condition, with a message and a redirect", () => {
    const items = [
      { type: "session", urlParams: [{ name: "pid" }] },
      questionVar("consent", select(["yes", "no"])),
      topBranch(
        "gate",
        [
          end({ message: "Thanks, $var.pid.value", redirectUrl: "https://panel.example/end?id=$var.pid.value" }),
        ] as never,
        {
          script: `$var.consent.is("no")`,
        },
      ),
      unitLoop("l", [
        inLoopBranch("check", [end({ name: "fail", outcome: "complete" }) as never], { script: "$unit.x > 1" }),
      ]),
    ];
    expect(validateDesignItems(inBlocks(items))).toEqual([]);
    expect(() => DesignItemsSchema.parse(inBlocks(items))).not.toThrow();
  });

  it("checks the redirect URL", () => {
    // End items go in a branch
    const inBranch = (extra: object) => ({ type: "branch", condition: { script: "true" }, children: [end(extra)] });
    expect(messages([inBranch({ redirectUrl: "panel.example/end" })])).toEqual([
      "The redirect URL must start with https:// (or http://)",
    ]);
    expect(messages([inBranch({ redirectUrl: "https://x/{{ 1 }}" })])).toEqual([
      "Redirect URLs can only use $var and $session references, not {{ }}",
    ]);
    expect(() => DesignItemsSchema.parse(inBlocks([inBranch({ outcome: "done" })]))).toThrow();
    // The session's values (the coder, required URL parameters) fit a panel's return link
    expect(messages([inBranch({ redirectUrl: "https://panel.example/end?id=$session.coder" })])).toEqual([]);
  });
});

describe("availableQuestions", () => {
  it("lists earlier questions, in a loop including its earlier questions", () => {
    const items = [
      questionVar("a"),
      unitLoop("l", [questionVar("b"), inLoopBranch("c", [questionVar("d")]), questionVar("e")]),
      unitLoop("m", [questionVar("f")]),
    ];
    const names = (at: (string | number)[]) => availableQuestions(items, at).map((q) => q.name);
    expect(names([1])).toEqual(["a"]);
    expect(names([1, "children", 1])).toEqual(["a", "b"]);
    expect(names([1, "children", 2])).toEqual(["a", "b", "d"]);
    expect(names([2, "children", 0])).toEqual(["a"]);
  });
});

describe("practice and check units", () => {
  const loop = (units: object, template = "$unit.text") => ({
    type: "unit_loop",
    id: "loop_1",
    units: { overlap: "spread", ...units },
    children: [
      { type: "layout", template },
      questionVar("sentiment", select(["pos", "neg"])),
      questionVar("note", { type: "unspecified" }),
    ],
  });
  it("check loop questions with a value to compare, and the texts of a check's end", () => {
    const ok = loop({
      practice: "before",
      practiceAnswers: { questions: [{ question: "sentiment", answer: "right", message: "See $unit.why" }] },
      checkAnswers: {
        questions: [{ question: "sentiment", answer: "right" }],
        health: { start: 3, wrong: -1, message: "Thank you.", redirectUrl: "https://panel.example/out" },
      },
    });
    expect(messages([ok]).filter((m) => /practice|check|redirect|message/i.test(m))).toEqual([]);
    const bad = loop({
      checkAnswers: {
        questions: [
          { question: "nope", answer: "right" },
          { question: "note", answer: "right" },
        ],
        health: { start: 3, wrong: -1, message: "$var.nope", redirectUrl: "panel.example" },
      },
    });
    expect(messages([bad])).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Check question 'nope' is not a question of this unit block"),
        expect.stringContaining("'note' can't be checked"),
        expect.stringContaining("nope"),
        expect.stringContaining("The redirect URL must start with https://"),
      ]),
    );
    const unnamed = loop({ checkAnswers: { questions: [{ question: "sentiment", answer: "" }] } });
    expect(messages([unnamed])).toContain("Choose the column with the right answers");
  });

  it("let any text show any column: a right answer shown is a deploy warning", () => {
    const shown = loop({ checkAnswers: { questions: [{ question: "sentiment", answer: "right" }] } }, "$unit.right");
    expect(messages([shown]).filter((m) => m.includes("right"))).toEqual([]);
  });
});

describe("instructions", () => {
  it("are for questions in unit loops, on the question item; at the top level the schema refuses them", () => {
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      children: [
        { type: "layout", template: "$unit.text" },
        {
          type: "question",
          name: "topic",
          instruction: "Code the **headline**, $var.nope",
          instructionOpen: "first",
          variable: { type: "confirm", question: "?" },
        },
      ],
    };
    expect(validateDesignItems(inBlocks([loop] as never)).map((i) => i.message)).toEqual([
      expect.stringContaining("nope"),
    ]);
    const top = {
      type: "question",
      name: "age",
      instruction: "Whole years",
      variable: { type: "numeric", question: "Age?" },
    };
    expect(validateDesignItems(inBlocks([top] as never)).map((i) => i.message)).toContainEqual(
      "Instructions are for annotation questions: put details in the question text",
    );
  });
});
