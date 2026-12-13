// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Present } from "@annotinder/contracts";
import { PresenceIndicator } from "./PresenceIndicator";

// Who else is active in the study, in its header (the server leaves yourself out of what it sends).

afterEach(cleanup);

const since = new Date(2026, 0, 5, 10, 42);
const person = (user: number, name: string, page: Present["page"]): Present => ({ user, name, page, since });

describe("PresenceIndicator", () => {
  it("shows the others by first name and page, the rest as a count", () => {
    render(
      <PresenceIndicator
        who={[
          person(2, "Anna Smith", "Design"),
          person(3, "ben@uni.nl", "Units"),
          person(4, "Cas", "Results"),
          person(5, "Dee", "Overview"),
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["Anna · Questions", "ben · Units", "Cas · Results", "+1"]);
    expect(screen.getByText("+1").getAttribute("title")).toMatch(/^Dee is active · Overview, since 10:42/);
  });

  it("shows nothing while nobody else is active", () => {
    const { container } = render(<PresenceIndicator who={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
