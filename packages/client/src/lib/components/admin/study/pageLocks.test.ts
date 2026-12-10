import { describe, expect, it } from "vitest";
import { lockedPages } from "./pageLocks";

describe("pages that wait for the units", () => {
  it("are Design and Coders in a new study: no units, no design, not said to have none", () => {
    expect([...lockedPages(false, 0, 0)]).toEqual(["Design", "Coders"]);
  });

  it("are none once there are units or a design, or the study has no units, or before it is known", () => {
    expect(lockedPages(false, 3, 0).size).toBe(0);
    expect(lockedPages(false, 0, 1).size).toBe(0);
    expect(lockedPages(true, 0, 0).size).toBe(0);
    expect(lockedPages(undefined, 0, 0).size).toBe(0);
    expect(lockedPages(false, undefined, 0).size).toBe(0);
  });
});
