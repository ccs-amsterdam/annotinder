import { describe, expect, it } from "vitest";
import { DESIGN_FORMAT_VERSION } from "./format.js";
import { DesignWriteSchema } from "./designVersion.js";
import { RecipeSchema, withFormatSettings } from "../recipe.js";
import {
  format7ConditionLinks,
  formatSettings,
  groupsNeedingUnits,
  groupsNeedingUnitsMessage,
  upgradeDesign,
} from "./upgrade.js";
import { semanticIssues } from "./validation.js";
import { designItems } from "./session.js";
import { inBlocks } from "./testBlocks.js";

// Designs of format 1 (AnnoTinder 0.9) in format 2 (design/upgrade.ts):
// `coderParam`, `$session.coder`, and session names that became built in.

const confirm = (name: string, question: string) => ({
  type: "question",
  name,
  variable: { type: "confirm", question },
});

/** A crowd's design of AnnoTinder 0.9, with a panel id from the link and a return link with it. */
const crowd = {
  session: {
    invite: { mode: "crowd", coderParam: { param: "PROLIFIC_PID" } },
    end: { redirectUrl: "https://panel.example/done?id=$session.coder" },
  },
  items: [confirm("hello", "Hi $session.coder, $session.coder_x")],
};

describe("format 1 designs", () => {
  it("get participantParam (the study's, format 3), and a crowd's $session.coder is the participant id", () => {
    const upgraded = upgradeDesign(crowd, 1);
    expect(formatSettings(crowd, 1)).toMatchObject({
      kind: "crowd",
      participantParam: { param: "PROLIFIC_PID" },
    });
    expect(upgraded.session).toEqual({
      end: { redirectUrl: "https://panel.example/done?id=$session.participant_id" },
    });
    expect(JSON.stringify(upgraded.items)).toContain("Hi $session.participant_id, $session.coder_x");
    // Not in place, and a current design stays as it is
    expect(crowd.session.invite).toHaveProperty("coderParam");
    expect(upgradeDesign(crowd, DESIGN_FORMAT_VERSION)).toBe(crowd);
  });

  it("make expert coders' $session.coder their name: the id the researcher gave them then", () => {
    const experts = {
      session: { invite: { mode: "coders", link: "per_coder" } },
      items: [confirm("q", "Hi $session.coder, $session.coder_x")],
    };
    expect(upgradeDesign(experts, 1)).toEqual({
      session: {},
      items: inBlocks([confirm("q", "Hi $session.coder_name, $session.coder_x")]),
    });
    // Without an invitation nobody knows who coded: it stays
    const open = { items: [confirm("q", "$session.coder")] };
    expect(upgradeDesign(open, 1)).toEqual({ items: inBlocks(open.items) });
  });

  it("rename URL parameters and experiments with names now built in, keeping their key in links", () => {
    const design = {
      session: {
        invite: { mode: "crowd", coderParam: { param: "pid" } },
        urlParams: [{ name: "email" }, { name: "participant_id", param: "PID2" }, { name: "email_param" }],
      },
      items: [
        confirm("q", "$session.email $session.participant_id $session.coder $var.pseudonym.value"),
        {
          type: "experiment",
          name: "pseudonym",
          variable: { type: "experiment", draw: "url_param", param: "email", selectsUnits: true },
        },
      ],
    };
    const upgraded = upgradeDesign(design, 1);
    expect(upgraded.session.urlParams).toEqual([
      { name: "email_param_param", param: "email" },
      { name: "participant_id_param", param: "PID2" },
      { name: "email_param" },
    ]);
    const [block] = upgraded.items as unknown as { children: { variable: { question: string } }[] }[];
    expect(block!.children[0]!.variable.question).toBe(
      "$var.email_param_param.value $var.participant_id_param.value $session.participant_id $var.pseudonym_param.value",
    );
    expect(block!.children[1]).toMatchObject({ name: "pseudonym_param", variable: { param: "email_param_param" } });
    // The result passes validation's name checks
    const issues = semanticIssues(designItems(upgraded as never)).map((i) => i.message);
    expect(issues.filter((m) => /built in|session value/.test(m))).toEqual([]);
  });

  it("are converted where a design comes in: the design API and recipes", () => {
    const written = DesignWriteSchema.parse({ formatVersion: 1, ...crowd });
    expect(written.formatVersion).toBe(DESIGN_FORMAT_VERSION);
    expect(written.session).not.toHaveProperty("invite");
    // Without a format: the current one, so coderParam is refused
    expect(DesignWriteSchema.safeParse(crowd).success).toBe(false);
    const recipe = RecipeSchema.parse({ name: "Old", kind: "crowd", design: { formatVersion: 1, ...crowd } });
    expect(recipe.design.session).not.toHaveProperty("invite");
    // Its invitation goes to the study, unless the recipe says who codes itself
    const old = { name: "Old", design: { formatVersion: 2, items: [], session: { invite: { mode: "coders" } } } };
    expect(RecipeSchema.parse(withFormatSettings(old)).kind).toEqual("team");
    expect(RecipeSchema.parse(withFormatSettings({ ...old, kind: "crowd" })).kind).toEqual("crowd");
  });

  it("format 3 to 4: a condition from a URL parameter is a balanced one the parameter sets", () => {
    const experiment = (draw: string) => ({
      type: "experiment",
      name: "arm",
      variable: { type: "experiment", draw, param: "arm_param", options: [{ value: "a" }] },
    });
    expect(upgradeDesign({ items: [experiment("url_param")] }, 3)).toEqual({
      items: inBlocks([experiment("balanced")]),
    });
  });

  it("format 4 to 5: a gold check's health gets the named end item's message and redirect; the item stays", () => {
    const end = {
      type: "end",
      name: "low_quality",
      outcome: "screenout",
      message: "Thanks, $var.name",
      redirectSetting: "panel_out",
    };
    // Format 6: practice units placed as before
    const loop = (health: object, practice?: string) => ({
      type: "unit_loop",
      id: "loop_1",
      units: { goldCheck: { questions: ["topic"], health }, ...(practice ? { practice } : {}) },
      children: [],
    });
    const branch = { type: "branch", condition: { script: "false" }, children: [end] };
    const old = { items: [branch, loop({ start: 3, wrong: -1, end: "low_quality" })] };
    const upgraded = { start: 3, wrong: -1, message: "Thanks, $var.name", redirectSetting: "panel_out" };
    // As format 9 had it (format 10 renames the check)
    expect(upgradeDesign(old, 4, 10)).toEqual({ items: [...inBlocks([branch]), loop(upgraded, "spread")] });
    // An end item that isn't there: the health ends without a message
    expect(upgradeDesign({ items: [loop({ start: 3, wrong: -1, end: "gone" })] }, 4, 10)).toEqual({
      items: [loop({ start: 3, wrong: -1 }, "spread")],
    });
  });

  it("format 2 to 3: the responsive layouts setting goes", () => {
    const old = { items: [], session: { display: { layouts: "responsive", theme: "dark" } } };
    expect(upgradeDesign(old, 2)).toEqual({ items: [], session: { display: { theme: "dark" } } });
    const plain = { items: [], session: {} };
    expect(upgradeDesign(plain, 2)).toEqual(plain);
  });

  it("format 2 to 3: who codes is the study's setting", () => {
    const names = { items: [], session: { invite: { mode: "coders", link: "pick_name", nameDevices: "any" } } };
    expect(upgradeDesign(names, 2).session).toEqual({});
    expect(formatSettings(names, 2)).toEqual({ kind: "team", distribution: { mode: "own" } });
    const crowd = { items: [], session: { invite: { mode: "crowd", maxCoders: 5 }, urlParams: [{ name: "s" }] } };
    expect(upgradeDesign(crowd, 2).session).toEqual({ urlParams: [{ name: "s" }] });
    expect(formatSettings(crowd, 2)).toEqual({ kind: "crowd", maxCoders: 5 });
    // Format 1's coderParam is the participant id's
    const panel = { items: [], session: { invite: { mode: "crowd", coderParam: { param: "PID" } } } };
    expect(formatSettings(panel, 1)).toEqual({ kind: "crowd", participantParam: { param: "PID" } });
    // An optional participant id: a single link
    const optional = {
      items: [],
      session: { invite: { mode: "crowd", participantParam: { param: "PID", optional: true } } },
    };
    expect(formatSettings(optional, 2)).toEqual({ kind: "crowd" });
    expect(formatSettings({ items: [] }, 2)).toBeNull();
  });

  it("format 2 to 3: dividing units is the study's setting, until coders agree a stop item; experiment options are a value and a weight", () => {
    const loop = (units: object, id = "loop_1", children: object[] = []) => ({
      type: "unit_loop",
      id,
      units,
      children,
    });
    const old = {
      items: [
        {
          type: "experiment",
          name: "arm",
          variable: {
            type: "experiment",
            draw: "random",
            options: [{ value: "a", label: "A", color: "red", weight: 2 }],
          },
        },
        loop({ part: "pre", divide: { until: { agree: 2, on: "q" }, codersPerUnit: { max: 4 } } }),
        loop({ sameAsPrevious: true }, "loop_2"),
      ],
    };
    expect(upgradeDesign(old, 2).items).toEqual([
      ...inBlocks([
        {
          type: "experiment",
          name: "arm",
          variable: { type: "experiment", draw: "random", options: [{ value: "a", weight: 2 }] },
        },
      ]),
      loop({ part: "pre", practice: "spread" }, "loop_1", [
        // With the defaults of then spelled out (format 14)
        {
          type: "stop",
          reason: "agreed",
          when: [{ question: "q", agree: 2 }],
          scope: { for: "everyone", blocks: "this" },
        },
      ]),
      loop({ practice: "spread" }, "loop_2"),
    ]);
    expect(formatSettings(old, 2)).toEqual({
      distribution: { mode: "divided", divide: { codersPerUnit: { min: 2, max: 4 } } },
    });
    // Format 2's saturate (units closest to done first): a batch of one unit
    const saturate = { items: [loop({ divide: { codersPerUnit: { min: 2 }, priority: "saturate" } })] };
    expect(formatSettings(saturate, 2)?.distribution).toEqual({
      mode: "divided",
      divide: { codersPerUnit: { min: 2 }, batchSize: 1 },
    });
    expect(formatSettings({ items: [loop({})] }, 2)).toBeNull();
    // Expert coders' loops never divided; nor did a loop with the previous loop's units
    expect(formatSettings({ ...old, session: { invite: { mode: "coders" } } }, 2)).toEqual({
      kind: "team",
      distribution: { mode: "own" },
    });
    const reused = { items: [loop({ sameAsPrevious: true, divide: { codersPerUnit: { min: 2 } } })] };
    expect(formatSettings(reused, 2)).toBeNull();
    expect(formatSettings(old, 3)).toBeNull();
  });

  describe("format 5 to 6", () => {
    const question = (name: string) => confirm(name, "?");
    const loop = (id: string, extra: object = {}) => ({
      type: "unit_loop",
      id,
      units: { practice: "spread" },
      children: [question(`${id}_q`)],
      ...extra,
    });
    const old5 = (id: string, extra: object = {}) => ({
      type: "unit_loop",
      id,
      children: [question(`${id}_q`)],
      ...extra,
    });
    const block = (children: unknown[], extra: object = {}) => ({ type: "coder_block", ...extra, children });

    it("puts each run of coder items in a coder block, in order", () => {
      const end = {
        type: "branch",
        condition: { script: "true" },
        children: [{ type: "end", name: "e", outcome: "complete" }],
      };
      const old = { items: [question("a"), question("b"), old5("loop_1"), end, question("c")] };
      expect(upgradeDesign(old, 5).items).toEqual([
        block([question("a"), question("b")]),
        loop("loop_1"),
        block([end, question("c")]),
      ]);
    });

    it("makes a branch around unit loops the blocks' conditions, its else items blocks with the opposite", () => {
      const condition = { script: "$var.a.answered" };
      const old = {
        items: [
          question("a"),
          {
            type: "branch",
            label: "Treated",
            condition,
            children: [question("b"), old5("loop_1", { condition: { script: "$var.b.answered" } }), question("c")],
            elseChildren: [old5("loop_2")],
          },
          old5("loop_3"),
        ],
      };
      const upgraded = upgradeDesign(old, 5);
      expect(upgraded.items).toEqual([
        block([question("a")]),
        block([question("b")], { label: "Treated", condition }),
        loop("loop_1", { condition: { script: "$var.a.answered && $var.b.answered" } }),
        block([question("c")], { label: "Treated", condition }),
        loop("loop_2", { condition: { script: "!$var.a.answered" } }),
        loop("loop_3"),
      ]);
      expect(semanticIssues(designItems(upgraded as never))).toEqual([]);
      // An advanced script stays as it was, in parentheses
      const script = {
        items: [
          {
            type: "branch",
            condition: { script: "$var.a.value > 2 + 1" },
            children: [old5("loop_1")],
            elseChildren: [old5("loop_2")],
          },
        ],
      };
      expect(upgradeDesign(script, 5).items).toEqual([
        loop("loop_1", { condition: { script: "$var.a.value > 2 + 1" } }),
        loop("loop_2", { condition: { script: "!($var.a.value > 2 + 1)" } }),
      ]);
    });

    it("keeps a branch of only coder items in a coder block as it is", () => {
      const branch = {
        type: "branch",
        condition: { script: "true" },
        children: [question("a")],
        elseChildren: [question("b")],
      };
      expect(upgradeDesign({ items: [branch] }, 5).items).toEqual([block([branch])]);
    });

    it("links each listed group that selected units to the condition set of its name", () => {
      const groups = (variable: object) => ({
        type: "experiment",
        name: "arm",
        variable: { type: "experiment", draw: "balanced", ...variable },
      });
      const listed = groups({ selectsUnits: true, options: [{ value: "a", weight: 2 }, { value: "b;c" }] });
      expect(upgradeDesign({ items: [listed] }, 5, 6).items).toEqual([
        block([groups({ options: [{ value: "a", weight: 2, units: "a" }, { value: "b;c" }] })]),
      ]);
      // In format 8 they are a group set of the units: the item goes
      expect(upgradeDesign({ items: [listed, question("q")] }, 5).items).toEqual([block([question("q")])]);
      // Groups that didn't select units: no links
      const plain = groups({ options: [{ value: "a" }] });
      expect(upgradeDesign({ items: [plain] }, 5).items).toEqual([block([plain])]);
      // Unlisted groups were condition_set's values: only with the units
      const unlisted = { items: [groups({ selectsUnits: true })] };
      expect(groupsNeedingUnits(unlisted, 5)).toEqual(["arm"]);
      expect(groupsNeedingUnits({ items: [listed] }, 5)).toEqual([]);
      expect(groupsNeedingUnits(unlisted, 6)).toEqual([]);
      const refused = DesignWriteSchema.safeParse({ formatVersion: 5, ...unlisted });
      expect(refused.error?.issues.map((i) => i.message)).toEqual([groupsNeedingUnitsMessage(["arm"])]);
      expect(RecipeSchema.safeParse({ name: "Old", design: { formatVersion: 5, ...unlisted } }).success).toBe(false);
    });

    it("places practice units as before: spread, where the loop didn't say", () => {
      const before = old5("loop_1", { units: { practice: "before", gold: "after" } });
      expect(upgradeDesign({ items: [before, old5("loop_2")] }, 5, 10).items).toEqual([
        { ...before, units: { practice: "before", gold: "after" } },
        loop("loop_2"),
      ]);
    });
  });

  describe("format 7 to 8", () => {
    const groups = (name: string, options: object[]) => ({
      type: "experiment",
      name,
      variable: { type: "experiment", draw: "balanced", options },
    });
    const linked = groups("arm", [{ value: "a", units: "set_a" }, { value: "b" }]);
    const plain = groups("other", [{ value: "x" }]);
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      condition: { script: '$var.arm.is("a") && $var.other.is("x")' },
      children: [{ type: "layout", template: "{{$var.arm.label}} $var.armed.value" }],
    };

    it("makes Random groups linked to condition sets a group set: the item goes, references read $coder.groups", () => {
      const design = { items: [{ type: "coder_block", children: [linked, plain] }, loop] };
      expect(format7ConditionLinks(design.items)).toEqual(
        new Map([
          [
            "arm",
            new Map([
              ["a", "set_a"],
              ["b", null],
            ]),
          ],
        ]),
      );
      expect(upgradeDesign(design, 7).items).toEqual([
        { type: "coder_block", children: [plain] },
        {
          ...loop,
          condition: { script: '$coder.groups.arm.is("a") && $var.other.is("x")' },
          children: [{ type: "layout", template: "{{$coder.groups.arm.label}} $var.armed.value" }],
        },
      ]);
    });

    it("drops a coder block left empty, and leaves designs without links alone", () => {
      const design = { items: [{ type: "coder_block", children: [linked] }, loop] };
      expect(upgradeDesign(design, 7).items).toHaveLength(1);
      const without = { items: [{ type: "coder_block", children: [plain] }, loop] };
      expect(upgradeDesign(without, 7)).toEqual(without);
    });
  });

  describe("format 8 to 9", () => {
    it("reads the pseudo-ID as $session.pseudo_id; a URL parameter of that name gets _param, keeping its key", () => {
      const design = {
        session: {
          urlParams: [{ name: "pseudo_id" }, { name: "wave" }],
          end: { redirectUrl: "x?p=$session.pseudo_id" },
        },
        items: [
          confirm("q", "Hi $session.pseudonym ($session.pseudo_id, $session.pseudonym_x, $session.wave)"),
          { type: "experiment", name: "arm", variable: { type: "experiment", stratify: ["session.pseudo_id"] } },
        ],
      };
      const upgraded = upgradeDesign(design, 8, 9);
      expect(upgraded.session).toEqual({
        urlParams: [{ name: "pseudo_id_param", param: "pseudo_id" }, { name: "wave" }],
        end: { redirectUrl: "x?p=$session.pseudo_id_param" },
      });
      expect(upgraded.items).toEqual([
        confirm("q", "Hi $session.pseudo_id ($session.pseudo_id_param, $session.pseudonym_x, $session.wave)"),
        { type: "experiment", name: "arm", variable: { type: "experiment", stratify: ["session.pseudo_id_param"] } },
      ]);
    });
  });

  describe("format 9 to 10", () => {
    it("a stop item's groups scope says for whom: all is everyone (the default), own the group", () => {
      const stop = (scope?: object) => ({ type: "stop", reason: "done", when: [], ...(scope ? { scope } : {}) });
      const design = {
        items: [
          {
            type: "unit_loop",
            id: "loop_1",
            children: [stop({ groups: "own", blocks: "all" }), stop({ groups: "all" }), stop()],
          },
        ],
      };
      expect(upgradeDesign(design, 9, 10).items).toEqual([
        { type: "unit_loop", id: "loop_1", children: [stop({ blocks: "all", for: "group" }), stop(), stop()] },
      ]);
    });
  });

  describe("format 10 to 11", () => {
    it("makes gold units check units, with their right answers in answer_<q> and practice messages from feedback_<q>", () => {
      const design = {
        items: [
          {
            type: "unit_loop",
            id: "loop_1",
            units: {
              gold: "after",
              goldCheck: { questions: ["topic"], health: { start: 2, wrong: -1 } },
              practiceCheck: { questions: ["topic"], message: "Look again", retry: false },
            },
            children: [{ type: "layout", template: '{{#if $unit.test_set == "gold"}}Careful{{/if}} $unit.text' }],
          },
        ],
      };
      expect(upgradeDesign(design, 10).items).toEqual([
        {
          type: "unit_loop",
          id: "loop_1",
          units: {
            check: "after",
            checkAnswers: {
              questions: [{ question: "topic", answer: "answer_topic" }],
              health: { start: 2, wrong: -1 },
            },
            practiceAnswers: {
              questions: [{ question: "topic", answer: "answer_topic", message: "$unit.feedback_topic" }],
              message: "Look again",
              retry: false,
            },
          },
          children: [{ type: "layout", template: '{{#if $unit.test_set == "check"}}Careful{{/if}} $unit.text' }],
        },
      ]);
    });
  });

  describe("format 11 to 12", () => {
    it("drops the unit fields that were sets, keeping the data fields", () => {
      const units = {
        fields: [
          { name: "text", type: "text" },
          { name: "coder_set", type: "set" },
          { name: "test_set", type: "test_set" },
          { name: "framing", type: "group" },
          { name: "n", type: "number" },
        ],
      };
      expect(upgradeDesign({ items: [], units }, 11).units).toEqual({
        fields: [
          { name: "text", type: "text" },
          { name: "n", type: "number" },
        ],
      });
      expect(upgradeDesign({ items: [] }, 11)).toEqual({ items: [] });
    });
  });

  describe("format 12 to 13", () => {
    it("reads URL parameters as design variables: $var.<name>.value, and balances within them by name", () => {
      const design = {
        session: {
          urlParams: [{ name: "wave" }, { name: "age", coderDetail: { personalData: true } }],
          end: { redirectUrl: "x?w=$session.wave&c=$session.coder" },
        },
        items: [
          confirm("q", "Wave $session.wave::markdown, $session.wave_x, $session.age"),
          {
            type: "experiment",
            name: "arm",
            variable: { type: "experiment", draw: "balanced", stratify: ["session.wave", "session.source", "q"] },
          },
        ],
      };
      const upgraded = upgradeDesign(design, 12);
      expect(upgraded.session.end).toEqual({ redirectUrl: "x?w=$var.wave.value&c=$session.coder" });
      expect(upgraded.items).toEqual([
        confirm("q", "Wave $var.wave.value::markdown, $session.wave_x, $session.age"),
        {
          type: "experiment",
          name: "arm",
          variable: { type: "experiment", draw: "balanced", stratify: ["wave", "session.source", "q"] },
        },
      ]);
      expect(upgradeDesign({ items: design.items }, 12)).toEqual({ items: design.items });
    });

    it("renames a URL parameter named like an item, keeping its key in links", () => {
      const design = {
        session: { urlParams: [{ name: "Arm" }, { name: "arm_param" }] },
        items: [
          confirm("q", "$session.Arm"),
          { type: "experiment", name: "arm", variable: { type: "experiment", draw: "balanced", param: "Arm" } },
        ],
      };
      const upgraded = upgradeDesign(design, 12);
      expect(upgraded.session.urlParams).toEqual([{ name: "Arm_param_param", param: "Arm" }, { name: "arm_param" }]);
      expect(upgraded.items).toEqual([
        confirm("q", "$var.Arm_param_param.value"),
        {
          type: "experiment",
          name: "arm",
          variable: { type: "experiment", draw: "balanced", param: "Arm_param_param" },
        },
      ]);
    });
  });
});

describe("format 13 to 14", () => {
  it("an end directly in a block with a condition is in a branch with it; a stop item keeps its old defaults", () => {
    const end = { type: "end", name: "out", outcome: "screenout" };
    const condition = { script: "$var.age.value < 18" };
    const stop = (scope?: object) => ({ type: "stop", reason: "done", when: [], ...(scope ? { scope } : {}) });
    const design = {
      items: [
        { type: "coder_block", condition, children: [end] },
        { type: "coder_block", children: [end] },
        { type: "unit_loop", id: "loop_1", children: [stop(), stop({ for: "me" }), stop({ for: "group", blocks: "all" })] },
      ],
    };
    expect(upgradeDesign(design, 13, 14).items).toEqual([
      { type: "coder_block", condition, children: [{ type: "branch", condition, children: [end] }] },
      // Without a condition it stays: a design issue
      { type: "coder_block", children: [end] },
      {
        type: "unit_loop",
        id: "loop_1",
        children: [
          stop({ for: "everyone", blocks: "this" }),
          stop({ for: "me" }),
          stop({ for: "group", blocks: "all" }),
        ],
      },
    ]);
  });
});
