import { describe, expect, it } from "vitest";
import { displayEntry } from "./hooks";

describe("the display that is recorded", () => {
  it("is the keys, and the theme where the coder chooses it", () => {
    expect(displayEntry("coder", "letters", "dark")).toEqual({ keys: "letters", theme: "dark" });
    expect(displayEntry("dark", "numbers", "dark")).toEqual({ keys: "numbers" });
  });
});
