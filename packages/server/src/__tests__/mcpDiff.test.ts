import { describe, expect, it } from "vitest";
import { diffDesigns } from "../mcp/diff.js";

// The draft against the live design, as diff_draft_vs_live reports it (mcp/diff.ts).

const q = (name: string, question = "?") => ({ type: "question", name, question });
const loop = (id: string, children: unknown[]) => ({ type: "unit_loop", id, children });

describe("diffDesigns", () => {
  it("reports items added, removed, changed, moved and reordered", () => {
    const live = { items: [q("age"), q("gender"), loop("main", [q("topic"), q("tone")]), q("done")] };
    const draft = {
      items: [q("intro"), q("gender"), q("age"), loop("main", [q("tone", "How negative?")]), q("topic")],
      session: { urlParams: [{ name: "wave" }] },
    };
    expect(diffDesigns(live, draft)).toEqual({
      added: ["question intro"],
      removed: ["question done"],
      changed: ["question tone"],
      moved: ["question topic"],
      reordered: ["top"],
      sessionChanged: true,
      publicChanged: false,
      unitFieldsChanged: false,
    });
  });

  it("doesn't call items moved when one is inserted before them, nor a change in key order a change", () => {
    const live = { items: [q("a"), loop("main", [q("b"), q("c")])] };
    const draft = {
      items: [q("new"), { question: "?", name: "a", type: "question" }, loop("main", [q("b"), q("c")])],
    };
    expect(diffDesigns(live, draft)).toMatchObject({ added: ["question new"], changed: [], moved: [], reordered: [] });
  });

  it("names loops' lists in reordering", () => {
    const live = { items: [loop("main", [q("b"), q("c")])] };
    const draft = { items: [loop("main", [q("c"), q("b")])] };
    expect(diffDesigns(live, draft).reordered).toEqual(["unit loop main/children"]);
  });
});
