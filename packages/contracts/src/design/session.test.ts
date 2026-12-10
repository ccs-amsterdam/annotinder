import { describe, expect, it } from "vitest";
import {
  CrowdInviteSchema,
  designItems,
  inviteKind,
  linkMaxCoders,
  loginRequired,
  sessionItem,
  splitDesignItems,
  studyInvite,
  type SessionSpec,
} from "./session.js";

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

describe("who codes: the study's kind of coders and the crowd's settings", () => {
  it("make the study's invitation; none while not chosen", () => {
    expect(studyInvite(null)).toBeNull();
    expect(studyInvite("expert", { maxCoders: 5 })).toEqual({ mode: "coders" });
    expect(studyInvite("crowd", { maxCoders: 5 })).toEqual({ mode: "crowd", maxCoders: 5 });
    expect(inviteKind(studyInvite("crowd")!)).toBe("crowd");
  });

  it("know a crowd link's most coders, and when coders sign in", () => {
    expect(linkMaxCoders(studyInvite("crowd", { maxCoders: 10 }))).toBe(10);
    expect(linkMaxCoders(studyInvite("expert"))).toBeUndefined();
    expect(loginRequired(studyInvite("expert"))).toBe(true);
    expect(loginRequired(studyInvite("crowd"))).toBe(false);
    expect(loginRequired(null)).toBe(false);
  });

  it("a crowd can't be required to sign in", () => {
    expect(CrowdInviteSchema.safeParse({ mode: "crowd", login: true }).success).toBe(false);
  });
});
