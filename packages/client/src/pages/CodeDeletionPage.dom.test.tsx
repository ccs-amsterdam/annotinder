// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CodeDeletionPage } from "./CodeDeletionPage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const KEY = "key-0123456789abcdef";

/** A server answering the deletion request with `respond`; the requests it got. */
function server(respond: () => Response) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => respond());
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const page = (deletionKey?: string) =>
  render(<CodeDeletionPage deployment="abc123" apiUrl="/api" deletionKey={deletionKey} />);
const button = () => screen.getByRole("button", { name: "Ask to delete my answers" }) as HTMLButtonElement;
/** Ticks "I want my answers deleted" (once), then asks. */
const ask = () => {
  const box = screen.getByRole("checkbox", { name: "I want my answers deleted" }) as HTMLInputElement;
  if (!box.checked) fireEvent.click(box);
  fireEvent.click(button());
};

describe("the deletion page", () => {
  it("explains that the researchers decide, and asks only when the button is pressed", () => {
    const fetch = server(() => new Response(null, { status: 204 }));
    page(KEY);
    expect(screen.getByText(/The researchers get a request to delete all your answers/)).toBeTruthy();
    expect(screen.getByText(/They decide on it/)).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the button works once the coder ticked that they want their answers deleted", () => {
    const fetch = server(() => new Response(null, { status: 204 }));
    page(KEY);
    expect(button().disabled).toBe(true);
    fireEvent.click(button());
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "I want my answers deleted" }));
    expect(button().disabled).toBe(false);
  });

  it("sends the link's key for its study, then says the request was sent", async () => {
    const fetch = server(() => new Response(null, { status: 204 }));
    page(KEY);
    ask();
    expect(await screen.findByText("Your request was sent to the researchers.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask to delete my answers" })).toBeNull();
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("/api/d/abc123/deletion");
    expect(init).toMatchObject({ method: "POST", body: JSON.stringify({ key: KEY }) });
  });

  it("says plainly that an unknown key doesn't work", async () => {
    server(() => Response.json({ error: "Unknown deletion key", code: "deletion_key_invalid" }, { status: 404 }));
    page(KEY);
    ask();
    expect(await screen.findByText("This link doesn't work")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask to delete my answers" })).toBeNull();
  });

  it("a link without a key doesn't work either, and asks nothing", () => {
    const fetch = server(() => new Response(null, { status: 204 }));
    page();
    expect(screen.getByText("This link doesn't work")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("another failure shows, and the coder can ask again", async () => {
    let ok = false;
    server(() => (ok ? new Response(null, { status: 204 }) : Response.json({ error: "Try later" }, { status: 503 })));
    page(KEY);
    ask();
    expect(await screen.findByText("Try later")).toBeTruthy();
    ok = true;
    ask();
    expect(await screen.findByText("Your request was sent to the researchers.")).toBeTruthy();
  });
});
