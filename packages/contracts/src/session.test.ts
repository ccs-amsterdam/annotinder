import { describe, expect, it } from "vitest";
import { coderAccess, reopenOf } from "./session.js";

describe("a coder's access", () => {
  const at = new Date("2026-12-01T10:00:00Z");
  const coder = { blocked: false, ended: null, canReopen: false, paused: false };

  it("is blocked first, then by how the session ended, then paused", () => {
    expect(coderAccess(coder)).toBe("open");
    expect(coderAccess({ ...coder, paused: true })).toBe("paused");
    expect(coderAccess({ ...coder, ended: { outcome: "complete" } })).toBe("finished");
    expect(coderAccess({ ...coder, ended: { outcome: "quit" } })).toBe("finished");
    expect(coderAccess({ ...coder, ended: { outcome: "complete" }, canReopen: true })).toBe("open");
    expect(coderAccess({ ...coder, ended: { outcome: "screenout" }, paused: true })).toBe("screened_out");
    expect(coderAccess({ ...coder, blocked: true, ended: { outcome: "complete" } })).toBe("blocked");
  });

  it("can go back to a completed session within the reopen time", () => {
    const complete = { ended: { outcome: "complete" as const, at }, deletionRequest: null };
    expect(reopenOf(complete, null, at.getTime())).toEqual({ until: null });
    expect(reopenOf(complete, 10, at.getTime() + 5 * 60_000)).toEqual({ until: new Date(at.getTime() + 600_000) });
    expect(reopenOf(complete, 10, at.getTime() + 11 * 60_000)).toBeNull();
    expect(reopenOf({ ...complete, deletionRequest: { at } }, null, at.getTime())).toBeNull();
    expect(reopenOf({ ended: { outcome: "screenout", at }, deletionRequest: null }, null, at.getTime())).toBeNull();
  });
});
