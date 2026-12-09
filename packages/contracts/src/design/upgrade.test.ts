import { describe, expect, it } from "vitest";
import { DESIGN_FORMAT_VERSION } from "./format.js";
import { DesignWriteSchema } from "./designVersion.js";
import { RecipeSchema } from "../recipe.js";
import { upgradeDesign } from "./upgrade.js";
import { semanticIssues } from "./validation.js";
import { designItems } from "./session.js";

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
  it("get participantParam, and a crowd's $session.coder is the participant id", () => {
    const upgraded = upgradeDesign(crowd, 1);
    expect(upgraded.session).toEqual({
      invite: { mode: "crowd", participantParam: { param: "PROLIFIC_PID" } },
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
      session: { invite: { mode: "coders" } },
      items: [confirm("q", "Hi $session.coder_name, $session.coder_x")],
    });
    // Without an invitation nobody knows who coded: it stays
    const open = { items: [confirm("q", "$session.coder")] };
    expect(upgradeDesign(open, 1)).toEqual(open);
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
    expect((upgraded.items[0] as { variable: { question: string } }).variable.question).toBe(
      "$session.email_param_param $session.participant_id_param $session.participant_id $var.pseudonym_param.value",
    );
    expect(upgraded.items[1]).toMatchObject({ name: "pseudonym_param", variable: { param: "email_param_param" } });
    // The result passes validation's name checks
    const issues = semanticIssues(designItems(upgraded as never)).map((i) => i.message);
    expect(issues.filter((m) => /built in|session value/.test(m))).toEqual([]);
  });

  it("are converted where a design comes in: the design API and recipes", () => {
    const written = DesignWriteSchema.parse({ formatVersion: 1, ...crowd });
    expect(written.formatVersion).toBe(DESIGN_FORMAT_VERSION);
    expect(written.session?.invite).toEqual({ mode: "crowd", participantParam: { param: "PROLIFIC_PID" } });
    // Without a format: the current one, so coderParam is refused
    expect(DesignWriteSchema.safeParse(crowd).success).toBe(false);
    const recipe = RecipeSchema.parse({ name: "Old", design: { formatVersion: 1, ...crowd } });
    expect(recipe.design.session?.invite).toEqual({ mode: "crowd", participantParam: { param: "PROLIFIC_PID" } });
  });

  it("format 2 to 3: the responsive layouts setting goes", () => {
    const old = { items: [], session: { display: { layouts: "responsive", theme: "dark" } } };
    expect(upgradeDesign(old, 2)).toEqual({ items: [], session: { display: { theme: "dark" } } });
    const plain = { items: [], session: {} };
    expect(upgradeDesign(plain, 2)).toBe(plain);
  });

  it("format 2 to 3: expert coders sign in; a link each and picking a name go", () => {
    const perCoder = { items: [], session: { invite: { mode: "coders", link: "per_coder" } } };
    expect(upgradeDesign(perCoder, 2).session).toEqual({ invite: { mode: "coders" } });
    const names = { items: [], session: { invite: { mode: "coders", link: "pick_name", nameDevices: "any" } } };
    expect(upgradeDesign(names, 2).session).toEqual({ invite: { mode: "coders" } });
    const crowd = { items: [], session: { invite: { mode: "crowd", maxCoders: 5 } } };
    expect(upgradeDesign(crowd, 2).session).toEqual(crowd.session);
  });
});
