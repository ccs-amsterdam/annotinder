import { describe, expect, it } from "vitest";
import { ParticipantParamSchema, designItems, sessionItem, splitDesignItems, type SessionSpec } from "./session.js";

describe("the design's Study entry (session and public info)", () => {
  const session: SessionSpec = {
    urlParams: [{ name: "wave", values: [{ value: "1" }, { value: "2" }] }],
  };
  const question = { type: "question", name: "q" };

  it("is the first item of the design's items, and comes out again", () => {
    const items = designItems({ items: [question], session, public: { title: "News" } });
    expect(items).toEqual([{ type: "session", ...session, public: { title: "News" } }, question]);
    expect(sessionItem(items)?.urlParams).toEqual(session.urlParams);
    expect(splitDesignItems(items)).toEqual({ items: [question], session, public: { title: "News" } });
  });

  it("is always there: without settings, an empty session and no public info", () => {
    expect(designItems({ items: [question] })).toEqual([{ type: "session" }, question]);
    expect(splitDesignItems([question])).toEqual({ items: [question], session: {}, public: null });
  });
});

describe("a crowd's participant id parameter", () => {
  it("is pseudonymous unless marked personal data", () => {
    expect(ParticipantParamSchema.parse({ param: "PROLIFIC_PID" })).toEqual({ param: "PROLIFIC_PID" });
    const personal = { param: "student", personalData: true };
    expect(ParticipantParamSchema.parse(personal)).toEqual(personal);
    expect(ParticipantParamSchema.safeParse({ param: "student", personalData: "yes" }).success).toBe(false);
  });
});
