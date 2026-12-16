import { describe, expect, it } from "vitest";
import { designErrors, designItems, validateDesignItems } from "@annotinder/contracts";
import { findItem } from "../../../codebook/tree";
import { ensureKeys, stripKeys } from "../../../design/itemEdit";
import { helpLink } from "../../../help/topicText";
import { helpTopic } from "../../../help/topics";
import { GUIDE_FLOW, GUIDE_SECTIONS, firstStepOn } from "./guideSteps";
import { parseGuideSection } from "./parseGuide";
import { sampleClient } from "./sampleClient";
import { SAMPLE } from "./sampleStudy";
import { closeGuide, goTo, guidePosition, openGuide } from "./guideStore";

const steps = GUIDE_FLOW.map((f) => f.step);
const FRONT = "---\ntitle: Intro\norder: 1\n---\n";
const parse = (text: string) => parseGuideSection(FRONT + text, "intro.md");

describe("a section's Markdown file", () => {
  it("is a section with a step per heading: its id, what it shows, and its text", () => {
    const section = parse(
      [
        "<!-- A note on the format: not a step. -->",
        "## The tree {#tree}",
        "<!-- page: Design, state: topic, select: topic, mark: tree -->",
        "- The coder's **path**.",
        "- Click an item.",
        "",
        "## The units {#units}",
        "<!-- page: Units, state: units -->",
        "Rows.",
        "## Only text {#text}",
        "Words.",
      ].join("\n"),
    );
    expect(section).toEqual({
      title: "Intro",
      order: 1,
      steps: [
        {
          id: "tree",
          title: "The tree",
          body: "- The coder's **path**.\n- Click an item.",
          sample: { page: "Design", state: "topic", select: "topic", mark: "tree" },
        },
        { id: "units", title: "The units", body: "Rows.", sample: { page: "Units", state: "units" } },
        { id: "text", title: "Only text", body: "Words." },
      ],
    });
  });

  it("says what is wrong, and where", () => {
    expect(() => parseGuideSection("## A {#a}\nText", "x.md")).toThrow("x.md: the front matter needs a title");
    expect(() => parse("Only a note")).toThrow("intro.md: no steps");
    expect(() => parse("## No id\nText")).toThrow('"## No id" needs an id');
    expect(() => parse("## A {#a}\n<!-- page: Units, state: units -->\n")).toThrow("intro.md #a: the step has no text");
    expect(() => parse("## A {#a}\n<!-- page: Nowhere, state: units -->\nText")).toThrow("#a: page is one of");
    expect(() => parse("## A {#a}\n<!-- page: Units, state: later -->\nText")).toThrow("#a: state is one of");
    expect(() => parse("## A {#a}\n<!-- page: Units, state: units, select: x -->\nText")).toThrow(
      'select goes with "page: Design"',
    );
    expect(() => parse("## A {#a}\n<!-- page: Units, state: units, item: x -->\nText")).toThrow('unknown "item"');
    expect(() => parse("## A {#a}\n<!-- a note -->\nText")).toThrow('"a note" should be "key: value"');
  });
});

describe("the guide's steps", () => {
  it("are a simple study where coders sign in from units to download, one with a public link, then useful features", () => {
    expect(GUIDE_SECTIONS.map((s) => [s.title, s.steps.map((st) => st.id)])).toEqual([
      [
        "A simple study where coders sign in",
        [
          "upload",
          "loop",
          "layout",
          "topic",
          "preview",
          "who-codes",
          "distribution",
          "sets",
          "sets-from-column",
          "deploy",
          "links",
          "sign-in",
          "coding",
          "results",
          "download",
        ],
      ],
      [
        "A simple study with a public link",
        [
          "crowd-start",
          "crowd-age",
          "crowd",
          "crowd-groups",
          "crowd-queue",
          "crowd-anonymous",
          "crowd-recruit",
          "crowd-continue",
          "crowd-finished",
          "crowd-progress",
        ],
      ],
      ["Useful features", ["conditional", "screening", "url-params", "experiment", "condition-layout", "comments"]],
      ["More on how the unit looks", ["fields", "highlights", "two-layouts", "spans", "options-from-spans"]],
    ]);
  });

  it("have unique ids, and each shows a page of the sample study", () => {
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    for (const s of steps) expect(s.sample, s.id).toBeDefined();
  });

  it("select items the sample study has in that state", () => {
    for (const s of steps) {
      // `session`: the Study entry, there in every design
      if (!s.sample?.select || s.sample.select === "session") continue;
      const items = SAMPLE[s.sample.state].items ?? [];
      expect(findItem(items, s.sample.select), `${s.id}: ${s.sample.select}`).not.toBeNull();
    }
  });

  it("link to help topics that are there", () => {
    for (const s of steps) {
      for (const [, href] of s.body.matchAll(/\]\(([^)]+)\)/g)) {
        const link = helpLink(href, "");
        expect(link && helpTopic(link.slug), `${s.id}: ${href}`).toBeTruthy();
      }
    }
  });
});

describe("the sample study", () => {
  it("never has a fixed key that is also an item's name (a step selects by either)", () => {
    for (const [name, state] of Object.entries(SAMPLE)) {
      const keys: string[] = [];
      const names: string[] = [];
      JSON.stringify(state.items, (k, v) => {
        if (k === "_key") keys.push(v);
        if (k === "name" && typeof v === "string") names.push(v);
        return v;
      });
      expect(
        keys.filter((k) => names.includes(k)),
        name,
      ).toEqual([]);
    }
  });

  it("has a valid design in every state", () => {
    for (const [name, state] of Object.entries(SAMPLE)) {
      if (!state.items) continue;
      const items = designItems({ items: stripKeys(ensureKeys(state.items)), session: state.session });
      expect(validateDesignItems(items, state.study.participantParam), name).toEqual([]);
    }
  });

  it("could be deployed once it has a set per coder", () => {
    const { items, study } = SAMPLE.sets;
    // Without the fixed keys a step selects by (the editor's own, never saved)
    expect(designErrors(stripKeys(items!), study.participantParam)).toEqual([]);
  });

  it("grows step by step: units, a design, coders who sign in with their sets, a deploy, answers", () => {
    expect(SAMPLE.start.units).toEqual([]);
    expect(SAMPLE.units.units).toHaveLength(12);
    expect(SAMPLE.topic.study.kind).toBe("team");
    expect(SAMPLE.topic.distribution).toEqual({ mode: "own" });
    expect(SAMPLE.crowd.study.kind).toBe("crowd");
    expect(SAMPLE.crowd.distribution).toEqual({ mode: "all" });
    expect(SAMPLE.sets.deployed).toBe(false);
    expect(SAMPLE.deployed.deployed).toBe(true);
    expect(SAMPLE.coded.coded).toEqual({ anna: 6, bob: 4, carla: 2 });
  });
});

describe("the sample study's API", () => {
  it("answers from its state", async () => {
    expect(await sampleClient(SAMPLE.sets).getDeployment()).toBeNull();
    expect((await sampleClient(SAMPLE.deployed).getDeployment())?.active).toBe(true);
    expect((await sampleClient(SAMPLE.sets).listCoders()).coders).toHaveLength(3);
  });

  it("refuses writes", async () => {
    await expect(sampleClient(SAMPLE.units).deleteUnit(1)).rejects.toThrow("can't be changed");
  });
});

describe("the guide's place", () => {
  it("opens a named step; else where it was last, if about the page; else the page's first step", () => {
    const at = (id: string) => {
      const f = GUIDE_FLOW.find((f) => f.step.id === id)!;
      return { section: f.s, step: f.i };
    };
    openGuide("Coders", "distribution");
    expect(guidePosition()).toEqual(at("distribution"));
    closeGuide();
    openGuide("Coders");
    expect(guidePosition()).toEqual(at("distribution"));
    openGuide("Units");
    expect(guidePosition()).toEqual(at("upload"));
    expect(firstStepOn("Results")).toEqual(at("results"));
    expect(firstStepOn("Settings")).toEqual(at("who-codes"));
    expect(firstStepOn("Preview")).toEqual({ section: 0, step: 0 });
    goTo(at("deploy"));
    closeGuide();
  });
});
