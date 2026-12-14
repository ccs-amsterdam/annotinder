import { describe, expect, it } from "vitest";
import { coderAccess, finishDeadline, reopenOf } from "./session.js";

describe("a coder's access", () => {
  const at = new Date("2026-12-01T10:00:00Z");
  const coder = {
    blocked: false,
    ended: null,
    canReopen: false,
    paused: false,
    pastDeadline: false,
    completedOnce: false,
  };

  it("is blocked first, then by how the session ended, then paused", () => {
    expect(coderAccess(coder)).toBe("open");
    expect(coderAccess({ ...coder, paused: true })).toBe("paused");
    expect(coderAccess({ ...coder, ended: { outcome: "complete" } })).toBe("finished");
    expect(coderAccess({ ...coder, ended: { outcome: "quit" } })).toBe("finished");
    expect(coderAccess({ ...coder, ended: { outcome: "complete" }, canReopen: true })).toBe("open");
    expect(coderAccess({ ...coder, ended: { outcome: "screenout" }, paused: true })).toBe("screened_out");
    expect(coderAccess({ ...coder, blocked: true, ended: { outcome: "complete" } })).toBe("blocked");
  });

  it("is timed out past the time to finish, unless the coder completed the study once", () => {
    expect(coderAccess({ ...coder, pastDeadline: true, paused: true })).toBe("timed_out");
    expect(coderAccess({ ...coder, pastDeadline: true, completedOnce: true })).toBe("finished");
    expect(coderAccess({ ...coder, pastDeadline: true, ended: { outcome: "complete" } })).toBe("finished");
    expect(coderAccess({ ...coder, pastDeadline: true, ended: { outcome: "screenout" } })).toBe("screened_out");
    expect(coderAccess({ ...coder, pastDeadline: true, blocked: true })).toBe("blocked");
  });

  it("has a deadline at the earlier of the time after starting and the date", () => {
    const day = new Date(at.getTime() + 24 * 60 * 60_000);
    expect(finishDeadline(at, { finishMinutes: null, finishBy: null })).toBeNull();
    expect(finishDeadline(at, { finishMinutes: 60, finishBy: null })).toEqual(new Date(at.getTime() + 3_600_000));
    expect(finishDeadline(at, { finishMinutes: null, finishBy: day })).toEqual(day);
    expect(finishDeadline(at, { finishMinutes: 2 * 24 * 60, finishBy: day })).toEqual(day);
  });

  it("can go back to a completed session within the reopen time", () => {
    const complete = { ended: { outcome: "complete" as const, at }, deletionRequest: null };
    expect(reopenOf(complete, null, at.getTime())).toEqual({ until: null });
    expect(reopenOf(complete, 10, at.getTime() + 5 * 60_000)).toEqual({ until: new Date(at.getTime() + 600_000) });
    expect(reopenOf(complete, 10, at.getTime() + 11 * 60_000)).toBeNull();
    expect(reopenOf({ ...complete, deletionRequest: { at } }, null, at.getTime())).toBeNull();
    expect(reopenOf({ ended: { outcome: "screenout", at }, deletionRequest: null }, null, at.getTime())).toBeNull();
  });

  it("can't go back past the time to finish", () => {
    const complete = { ended: { outcome: "complete" as const, at }, deletionRequest: null };
    const deadline = new Date(at.getTime() + 5 * 60_000);
    expect(reopenOf(complete, null, at.getTime(), deadline)).toEqual({ until: deadline });
    expect(reopenOf(complete, 10, at.getTime(), deadline)).toEqual({ until: deadline });
    expect(reopenOf(complete, 10, at.getTime() + 6 * 60_000, deadline)).toBeNull();
  });
});
