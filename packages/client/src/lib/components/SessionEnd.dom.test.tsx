// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { EndItem } from "@annotinder/contracts";
import type { SessionEnding } from "../studyManager/types";
import { SessionEnd, type SessionDeletion } from "./SessionEnd";

function endingWith(redirectUrl: string | null, outcome: EndItem["outcome"] = "complete"): SessionEnding {
  return { item: { type: "end", name: "done", outcome } as EndItem, message: null, redirectUrl };
}

const PANEL = "https://panel.example/back?id=7";
let assign: ReturnType<typeof vi.fn<(url: string | URL) => void>>;

beforeEach(() => {
  vi.useFakeTimers();
  assign = vi.fn();
  vi.spyOn(window.location, "assign").mockImplementation(assign);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the end screen's redirect", () => {
  it("is followed by itself after 3 seconds; before that the coder can follow its link", () => {
    render(<SessionEnd ending={endingWith(PANEL)} />);
    expect(screen.getByText("Continue").getAttribute("href")).toBe(PANEL);
    vi.advanceTimersByTime(2999);
    expect(assign).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(assign).toHaveBeenCalledWith(PANEL);
  });

  it("is not followed once the screen is gone", () => {
    render(<SessionEnd ending={endingWith(PANEL)} />).unmount();
    vi.advanceTimersByTime(10_000);
    expect(assign).not.toHaveBeenCalled();
  });

  it("in a preview is shown, not followed", () => {
    render(<SessionEnd ending={endingWith(PANEL)} preview />);
    vi.advanceTimersByTime(10_000);
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByText("Redirect (not followed in a preview)").getAttribute("href")).toBe(PANEL);
  });

  it("is only an http(s) address: another scheme is no redirect at all", () => {
    render(<SessionEnd ending={endingWith("javascript:alert(1)")} />);
    vi.advanceTimersByTime(10_000);
    expect(assign).not.toHaveBeenCalled();
    expect(screen.queryByText("Continue")).toBeNull();
    expect(screen.getByText("You can close this window now.")).toBeTruthy();
  });
});

describe("what the end screen says and offers", () => {
  it("how the session ended: finished, screened out, or quit", () => {
    render(<SessionEnd ending={null} />);
    expect(screen.getByText("Study Complete!")).toBeTruthy();
    cleanup();
    render(<SessionEnd ending={endingWith(null, "screenout")} />);
    expect(screen.getByText("Thank you")).toBeTruthy();
    expect(screen.getByText("This is the end of the study for you.")).toBeTruthy();
    cleanup();
    render(<SessionEnd ending={endingWith(null, "screenout")} quit />);
    expect(screen.getByText("You stopped this study")).toBeTruthy();
  });

  it("going back to the answers, while the server allows it", () => {
    const onReopen = vi.fn(async () => {});
    render(<SessionEnd ending={null} reopen={{ until: null }} onReopen={onReopen} />);
    fireEvent.click(screen.getByText("Go back to my answers"));
    expect(onReopen).toHaveBeenCalledTimes(1);
    cleanup();
    render(<SessionEnd ending={null} reopen={null} onReopen={onReopen} />);
    expect(screen.queryByText(/Go back to my answers/)).toBeNull();
  });

  it("says until when answers can be changed, then locked", () => {
    const until = new Date();
    until.setHours(23, 59, 0, 0);
    render(<SessionEnd ending={null} reopen={{ until }} onReopen={async () => {}} />);
    expect(screen.getByText(/You can change your answers until .*\. After that they are locked\./)).toBeTruthy();
  });

  it("asking to delete the answers: offered until asked, and not in a preview", () => {
    render(<SessionEnd ending={null} deletion={deletion()} />);
    expect(screen.getByText("Ask to delete my answers")).toBeTruthy();
    cleanup();
    render(<SessionEnd ending={null} deletion={deletion({ requested: true })} />);
    expect(screen.queryByText("Ask to delete my answers")).toBeNull();
    expect(screen.getByText("Your request to delete your answers was sent to the researchers.")).toBeTruthy();
    cleanup();
    render(<SessionEnd ending={null} deletion={deletion()} preview />);
    expect(screen.queryByText("Ask to delete my answers")).toBeNull();
    cleanup();
    render(<SessionEnd ending={null} />);
    expect(screen.queryByText("Ask to delete my answers")).toBeNull();
  });

  it("links the coder's studies, unless a redirect takes them elsewhere", () => {
    render(<SessionEnd ending={null} homeUrl="/code" />);
    expect(screen.getByText("Go to your studies").closest("a")!.getAttribute("href")).toBe("/code");
    cleanup();
    render(<SessionEnd ending={endingWith(PANEL)} homeUrl="/code" />);
    expect(screen.queryByText("Go to your studies")).toBeNull();
  });
});

/** What the end screen gets for deletion, with spies for what it asks. */
function deletion(fields: Partial<SessionDeletion> = {}): SessionDeletion {
  return {
    deletionKey: null,
    requested: false,
    onLoadKey: vi.fn(async () => {}),
    onRequest: vi.fn(async () => {}),
    ...fields,
  };
}

const KEY = "key-0123456789abcdef";
const shownLink = () => new URL((screen.getByLabelText("Deletion link") as HTMLInputElement).value);

describe("the deletion link on the end screen", () => {
  beforeEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, "", "/code/abc123?link=secret&pid=7");
  });

  it("is shown at once to a coder who just stopped for good, to copy or to ask now", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const stopped = deletion({ deletionKey: KEY });
    render(<SessionEnd ending={null} quit deletion={stopped} />);
    expect(screen.getByText("With this link you can ask for your answers to be deleted, now or later.")).toBeTruthy();
    // The page's own address, with only the key: not the link's secret or the participant id
    expect(shownLink().pathname).toBe("/code/abc123/delete");
    expect(shownLink().search).toBe(`?key=${KEY}`);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(shownLink().toString());
    await screen.findByRole("button", { name: "Copied" });
    // Asking works once the coder ticked that they want it
    const askNow = screen.getByRole("button", { name: "Ask now" }) as HTMLButtonElement;
    expect(askNow.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "I want my answers deleted" }));
    fireEvent.click(askNow);
    await vi.waitFor(() => expect(stopped.onRequest).toHaveBeenCalledTimes(1));
    expect(stopped.onLoadKey).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("says that the request was sent, and then doesn't offer to ask again", () => {
    render(<SessionEnd ending={null} quit deletion={deletion({ deletionKey: KEY })} />).rerender(
      <SessionEnd ending={null} quit deletion={deletion({ deletionKey: KEY, requested: true })} />,
    );
    expect(screen.getByText("Your request was sent to the researchers.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask now" })).toBeNull();
  });

  it("is offered on an ended session's end screen too: its key is asked for, then the link shown", async () => {
    const onLoadKey = vi.fn(async () => {});
    const view = render(<SessionEnd ending={null} deletion={deletion({ onLoadKey })} />);
    expect(screen.queryByLabelText("Deletion link")).toBeNull();
    fireEvent.click(screen.getByText("Ask to delete my answers"));
    await vi.waitFor(() => expect(onLoadKey).toHaveBeenCalledTimes(1));
    view.rerender(<SessionEnd ending={null} deletion={deletion({ onLoadKey, deletionKey: KEY })} />);
    expect(await screen.findByLabelText("Deletion link")).toBeTruthy();
    expect(shownLink().searchParams.get("key")).toBe(KEY);
  });

  it("says why the key could not be got", async () => {
    const onLoadKey = vi.fn(async () => Promise.reject(new Error("No connection")));
    render(<SessionEnd ending={null} deletion={deletion({ onLoadKey })} />);
    fireEvent.click(screen.getByText("Ask to delete my answers"));
    expect(await screen.findByText("No connection")).toBeTruthy();
  });
});
