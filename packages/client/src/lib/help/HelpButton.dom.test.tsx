// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HelpButton, HelpLink } from "./HelpButton";
import { closeHelp, useHelpTarget } from "./helpStore";
import { helpTopic } from "./topics";

afterEach(() => {
  cleanup();
  act(() => closeHelp());
});

/** The help topic that is open (null: none). */
const openTopic = () => renderHook(() => useHelpTarget()).result;

describe("HelpButton", () => {
  it("opens a popover with its text, and nothing more without a topic", () => {
    render(<HelpButton label="About the coders">The coders who sign in.</HelpButton>);
    const icon = screen.getByRole("button", { name: "About the coders" });
    expect(icon.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(icon);
    expect(icon.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog", { name: "About the coders" }).textContent).toContain("The coders who sign in.");
    expect(screen.queryByRole("button", { name: "More in help" })).toBeNull();
  });

  it("shows the topic's title and summary, and opens the topic from More in help", () => {
    const opened = openTopic();
    render(<HelpButton topic="sets#seeing-them" label="Help: sets" />);
    fireEvent.click(screen.getByRole("button", { name: "Help: sets" }));
    const popover = screen.getByRole("dialog", { name: "Help: sets" });
    expect(popover.textContent).toContain(helpTopic("sets")!.summary);
    fireEvent.click(screen.getByRole("button", { name: "More in help" }));
    expect(opened.current).toEqual({ slug: "sets", anchor: "seeing-them" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes with Escape, back to the icon", () => {
    render(<HelpButton label="About the title">The study's title.</HelpButton>);
    const icon = screen.getByRole("button", { name: "About the title" });
    fireEvent.click(icon);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(icon.getAttribute("aria-expanded")).toBe("false");
  });

  it("is named by its text when it shows one", () => {
    render(
      <HelpButton text="Numeric values" label="Numeric values">
        Numbers as values.
      </HelpButton>,
    );
    expect(screen.getByRole("button", { name: "Numeric values" })).toBeTruthy();
  });
});

describe("HelpLink", () => {
  it("opens the topic at once", () => {
    const opened = openTopic();
    render(<HelpLink topic="scripts">More about scripts</HelpLink>);
    fireEvent.click(screen.getByRole("button", { name: "More about scripts" }));
    expect(opened.current).toEqual({ slug: "scripts" });
  });
});
