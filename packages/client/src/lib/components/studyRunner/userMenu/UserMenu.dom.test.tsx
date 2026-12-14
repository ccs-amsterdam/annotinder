// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ContinueApi } from "../../../api/httpCoderApi";
import { CoderSettingsProvider } from "../../../context/CoderSettingsContext";
import { INITIAL_SNAPSHOT } from "../../../studyManager/snapshots";
import { coderIdentity } from "./coderIdentity";
import type { WayBack } from "./StopForNowDialog";
import { timeLeftText } from "./timeLeft";
import { UserMenu } from "./UserMenu";

beforeEach(() => window.history.replaceState(null, "", "/code/abc123?link=secret&pid=7"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A continue API with one link; what was asked of it. */
function continueApi() {
  const api = { getContinueLink: vi.fn(async () => ({ token: "continue-token" })) };
  return api as typeof api & ContinueApi;
}

/** The menu on screen, for a coder with this way back in (and this time to finish). */
function menu(wayBack: WayBack = null, identity = "Anonymous", deadline: Date | null = null) {
  const onStopForGood = vi.fn(async () => {});
  render(
    <CoderSettingsProvider>
      <UserMenu identity={identity} wayBack={wayBack} onStopForGood={onStopForGood} deadline={deadline} />
    </CoderSettingsProvider>,
  );
  return { onStopForGood, button: screen.getByRole("button", { name: "User menu" }) };
}

const open = () => fireEvent.click(screen.getByRole("button", { name: "User menu" }));
const choose = (item: string) => {
  open();
  fireEvent.click(screen.getByText(item));
};

describe("the time to finish", () => {
  it("shows what is left under who the coder is", () => {
    menu(null, "Anonymous", new Date(Date.now() + (3 * 24 + 1) * 60 * 60_000));
    open();
    expect(screen.getByText("3 days left")).toBeTruthy();
  });

  it("shows nothing without one", () => {
    menu();
    open();
    expect(screen.queryByText(/left$/)).toBeNull();
  });

  it("is counted in its largest whole unit", () => {
    const now = Date.UTC(2026, 11, 1);
    const at = (minutes: number) => timeLeftText(new Date(now + minutes * 60_000), now);
    expect(at(2 * 24 * 60)).toBe("2 days left");
    expect(at(47 * 60)).toBe("47 hours left");
    expect(at(119)).toBe("119 minutes left");
    expect(at(1)).toBe("1 minute left");
    expect(at(0)).toBe("Less than a minute left");
  });
});

describe("who the coder is", () => {
  const who = (fields: Partial<Parameters<typeof coderIdentity>[0]>) =>
    coderIdentity({ ...INITIAL_SNAPSHOT, ...fields });

  it("is the address of a coder who signs in", () => {
    expect(who({ joinedBy: "invited", login: "ada@example.org" })).toBe("ada@example.org");
    expect(who({ joinedBy: "signup", login: "bob@example.org" })).toBe("bob@example.org");
  });

  it("is the participant id of a link that carries one", () => {
    expect(who({ joinedBy: "participant_id", participantId: "12345" })).toBe("Participant 12345");
  });

  it("is Anonymous for a link without one, and in a preview", () => {
    expect(who({ joinedBy: "public" })).toBe("Anonymous");
    // (A URL parameter of that name on a public link is no participant id)
    expect(who({ joinedBy: "public", participantId: "12345" })).toBe("Anonymous");
    expect(who({})).toBe("Anonymous");
  });
});

describe("the user menu", () => {
  it("shows who the coder is at the top, then settings and the two ways to stop", () => {
    menu({ signIn: true }, "ada@example.org");
    expect(screen.queryByText("ada@example.org")).toBeNull();
    open();
    expect(screen.getByText("ada@example.org")).toBeTruthy();
    expect(screen.getByText("Settings")).toBeTruthy();
    expect(screen.getByText("Stop for now")).toBeTruthy();
    expect(screen.getByText("Stop for good")).toBeTruthy();
    expect(screen.queryByText(/Quit/)).toBeNull();
  });

  it("opens from its button, which says whether it is open", () => {
    const { button } = menu();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    open();
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("leaves the focus off its button when a dialog it opened closes (the keys go to the question)", async () => {
    const { button } = menu();
    choose("Stop for now");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).not.toBe(button);
  });
});

describe("the user menu's settings", () => {
  it("are the theme and the keyboard settings", () => {
    menu();
    choose("Settings");
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Appearance");
    expect(screen.getByRole("button", { name: "Dark" })).toBeTruthy();
    expect(dialog.textContent).toContain("Keyboard shortcuts");
    expect(screen.getByRole("switch", { name: "Answer with keys" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Show shortcut badges" })).toBeTruthy();
  });

  it("change the coder's settings", () => {
    menu();
    choose("Settings");
    const badges = screen.getByRole("switch", { name: "Show shortcut badges" });
    const before = badges.getAttribute("aria-checked");
    fireEvent.click(badges);
    expect(badges.getAttribute("aria-checked")).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("stop for now", () => {
  it("gives a coder who joined by a link their continue link, to copy for another device", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const api = continueApi();
    menu({ signIn: false, continueApi: api });
    expect(api.getContinueLink).not.toHaveBeenCalled();
    choose("Stop for now");
    const link = (await screen.findByLabelText("Continue link")) as HTMLInputElement;
    expect(screen.getByText(/To continue later on another device/)).toBeTruthy();
    // Only the continue token: not the link's secret or the participant id
    expect(new URL(link.value).pathname).toBe("/code/abc123");
    expect(new URL(link.value).search).toBe("?continue=continue-token");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(link.value);
    expect(screen.queryByText("Sign in on any device to continue.")).toBeNull();
  });

  it("tells a coder who signs in to sign in on any device, without a link", () => {
    menu({ signIn: true }, "ada@example.org");
    choose("Stop for now");
    expect(screen.getByText("Sign in on any device to continue.")).toBeTruthy();
    expect(screen.queryByLabelText("Continue link")).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
  });

  it("in a preview only says that the answers are saved", () => {
    menu(null);
    choose("Stop for now");
    expect(screen.getByText(/Your answers are saved as you go/)).toBeTruthy();
    expect(screen.queryByLabelText("Continue link")).toBeNull();
    expect(screen.queryByText("Sign in on any device to continue.")).toBeNull();
  });

  it("says why the continue link could not be got", async () => {
    const api = { getContinueLink: vi.fn(async () => Promise.reject(new Error("No connection"))) };
    menu({ signIn: false, continueApi: api as typeof api & ContinueApi });
    choose("Stop for now");
    expect(await screen.findByText("No connection")).toBeTruthy();
  });
});

describe("stop for good", () => {
  it("stops only after confirming", async () => {
    const { onStopForGood } = menu();
    choose("Stop for good");
    expect(screen.getByText("Stop for good?")).toBeTruthy();
    expect(screen.getByText(/you get a link to ask for your answers to be deleted/)).toBeTruthy();
    expect(onStopForGood).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Stop for good" }));
    await vi.waitFor(() => expect(onStopForGood).toHaveBeenCalledTimes(1));
  });

  it("does nothing when cancelled", () => {
    const { onStopForGood } = menu();
    choose("Stop for good");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onStopForGood).not.toHaveBeenCalled();
    expect(screen.queryByText("Stop for good?")).toBeNull();
  });

  it("says that it waits while saving waits for the connection", () => {
    render(<UserMenu identity="Anonymous" wayBack={null} onStopForGood={async () => {}} waitingForConnection />);
    choose("Stop for good");
    expect(screen.getByRole("status").textContent).toContain("Waiting for the connection");
  });
});
