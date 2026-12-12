import { describe, expect, it } from "vitest";
import { designEndings, linkParamPlaceholders, linkParams } from "./recruiter.js";
import type { SessionItem } from "./design/session.js";

describe("linkParams", () => {
  it("lists the participant id first, then the URL parameters; placeholders for the required ones", () => {
    const session: SessionItem = {
      type: "session",
      urlParams: [
        { name: "study", param: "STUDY_ID" },
        { name: "wave", values: [{ value: "1" }, { value: "2" }], default: "1" },
      ],
    };
    const params = linkParams(session, {
      signIn: false,
      participantParam: { param: "PROLIFIC_PID", pattern: "[0-9a-f]{24}" },
    });
    expect(params.map((p) => [p.key, p.required])).toEqual([
      ["PROLIFIC_PID", true],
      ["STUDY_ID", true],
      ["wave", false],
    ]);
    expect(params[0]).toMatchObject({ participantId: true, pattern: "[0-9a-f]{24}" });
    expect(params[2]).toMatchObject({ values: ["1", "2"], default: "1" });
    expect(linkParamPlaceholders(params)).toEqual(["PROLIFIC_PID=<participant id>", "STUDY_ID=<study>"]);
  });

  it("has no participant id for coders who sign in, nor without a design", () => {
    expect(linkParams(null, { signIn: true })).toEqual([]);
    expect(linkParams(null, null)).toEqual([]);
  });
});

describe("designEndings", () => {
  it("gives each outcome and redirect once, the normal end first, settings resolved", () => {
    const items = [
      { type: "session", end: { redirectSetting: "done" } },
      {
        type: "branch",
        condition: { script: "true" },
        children: [
          { type: "end", name: "a", outcome: "screenout", redirectUrl: "https://p.example/out" },
          { type: "end", name: "b", outcome: "screenout", redirectUrl: "https://p.example/out" },
          { type: "end", name: "c", outcome: "complete", redirectSetting: "unset" },
        ],
      },
    ];
    expect(designEndings(items, { done: "https://p.example/done" })).toEqual([
      { outcome: "complete", redirectUrl: "https://p.example/done" },
      { outcome: "complete", redirectUrl: null },
      { outcome: "screenout", redirectUrl: "https://p.example/out" },
    ]);
  });

  it("without an end: the normal end sends nowhere", () => {
    expect(designEndings([{ type: "session" }], {})).toEqual([{ outcome: "complete", redirectUrl: null }]);
  });
});
