import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ClosedNotice } from "./ClosedNotice";

describe("ClosedNotice", () => {
  it("gives the study's contact address below each closed state, if it has one", () => {
    for (const access of ["blocked", "paused", "timed_out", "screened_out"] as const) {
      const html = renderToStaticMarkup(
        <ClosedNotice
          closed={{ access, message: "Thanks", inSession: false, contact: { name: null, email: "lab@uni.nl" } }}
          ending={null}
          onCheckAgain={() => {}}
        />,
      );
      expect([access, html]).toEqual([access, expect.stringContaining('href="mailto:lab@uni.nl"')]);
    }
    const html = renderToStaticMarkup(
      <ClosedNotice
        closed={{ access: "paused", message: null, inSession: false, contact: null }}
        ending={null}
        onCheckAgain={() => {}}
      />,
    );
    expect(html).not.toContain("Write to");
  });
});
