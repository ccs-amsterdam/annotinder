// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { CoderChanges, Join, StudyResponse, StudyWrite } from "@annotinder/contracts";
import { CreateStudyDialog } from "../studyList/CreateStudyDialog";
import { asksAbout, change, clientWith, study, STUDY_KEY, withCache } from "./codersPageFixtures";
import { JoinSection } from "./JoinSection";

// How coders join is the study's: one line on the Coders page with a dialog
// to change it, saved as a draft. When turning sign-in on affects coders
// who are in, saving asks what happens to them.

afterEach(cleanup);

/** The section of a study (deployed or not, with these stored answers); its updateStudy. */
function section(
  start: Partial<StudyResponse>,
  {
    deployed = false,
    changes = { join: null, distribution: null } as CoderChanges,
    refuse = null as Error | null,
  } = {},
) {
  const updateStudy = vi.fn(async (_id: number, body: StudyWrite) => {
    if (refuse && body.existingCoders === undefined) throw refuse;
    return study({ ...start, join: body.join ?? null });
  });
  withCache(<JoinSection client={clientWith({ updateStudy })} />, [
    [STUDY_KEY, study(start)],
    [[...STUDY_KEY, "deployment"], deployed ? { designVersionId: 1 } : null],
    [[...STUDY_KEY, "coders", "changes"], changes],
    [[...STUDY_KEY, "coders", "distribution"], { draft: { mode: "all" }, deployed: null }],
  ]);
  return updateStudy;
}

const open = (name = "Change") => fireEvent.click(screen.getByRole("button", { name }));
const way = (name: RegExp) => screen.getByRole<HTMLInputElement>("radio", { name });
const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
const saved = (updateStudy: ReturnType<typeof section>, join: Join, extra: object = {}) =>
  waitFor(() => expect(updateStudy).toHaveBeenCalledWith(1, { name: "News", join, ...extra }));

describe("how coders join, on the Coders page", () => {
  it("not chosen: the line asks to choose, and the choice is saved", async () => {
    const updateStudy = section({});
    expect(screen.getByText("not chosen yet")).toBeTruthy();
    expect(screen.getByText(/can be deployed once you have chosen/)).toBeTruthy();
    open("Choose");
    expect(way(/Sign in by email/).checked).toBe(false);
    expect(way(/By a link, without signing in/).checked).toBe(false);
    expect(save().disabled).toBe(true);
    fireEvent.click(way(/Sign in by email/));
    expect(screen.getByText(/You add coders by email address/)).toBeTruthy();
    fireEvent.click(save());
    await saved(updateStudy, { signIn: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sign in by email: signing up is off, and its settings show only when it is on", async () => {
    const updateStudy = section({ join: { signIn: true } });
    expect(screen.getByText("Sign in by email")).toBeTruthy();
    open();
    const signup = screen.getByRole<HTMLInputElement>("checkbox", { name: /Anyone with the link can sign up/ });
    expect(signup.checked).toBe(false);
    expect(screen.queryByLabelText("Email domain")).toBeNull();
    expect(save().disabled).toBe(true);
    fireEvent.click(signup);
    fireEvent.change(screen.getByLabelText("Email domain"), { target: { value: "UNI.nl" } });
    fireEvent.change(screen.getByLabelText("Most coders who sign up"), { target: { value: "20" } });
    fireEvent.click(save());
    await saved(updateStudy, { signIn: true, signup: { open: true, emailDomain: "uni.nl", maxCoders: 20 } });
  });

  it("by a link: a participant id from a URL parameter, and at most N coders", async () => {
    const updateStudy = section({ join: { signIn: true } });
    open();
    fireEvent.click(way(/By a link, without signing in/));
    expect(screen.getByText(/Anyone with the link takes part, under a random id/)).toBeTruthy();
    expect(screen.queryByText("URL parameter")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /The link carries a participant id/ }));
    fireEvent.change(screen.getByLabelText("URL parameter"), { target: { value: "PROLIFIC_PID" } });
    fireEvent.change(screen.getByLabelText("Most coders by the link"), { target: { value: "50" } });
    fireEvent.click(save());
    await saved(updateStudy, { signIn: false, participantParam: { param: "PROLIFIC_PID" }, maxCoders: 50 });
  });

  it("says what is chosen in one line, and that a deployed study needs a deploy to apply a change", () => {
    section({ join: { signIn: false, participantParam: { param: "pid" }, maxCoders: 50 } });
    expect(screen.getByText("By a link, without signing in, participant id from ?pid, at most 50 coders")).toBeTruthy();
    expect(screen.queryByText("Saved; deploy to apply it.")).toBeNull();
    cleanup();
    section({ join: { signIn: true }, deployedJoin: { signIn: false } }, { deployed: true });
    expect(screen.getByText("Saved; deploy to apply it.")).toBeTruthy();
    cleanup();
    section({ join: { signIn: true }, deployedJoin: { signIn: true } }, { deployed: true });
    expect(screen.queryByText("Saved; deploy to apply it.")).toBeNull();
  });

  it("warns that a set per coder doesn't go with joining by a link", () => {
    withCache(<JoinSection client={clientWith({})} />, [
      [STUDY_KEY, study({ join: { signIn: true } })],
      [[...STUDY_KEY, "coders", "distribution"], { draft: { mode: "own" }, deployed: null }],
    ]);
    open();
    expect(screen.queryByText(/The unit distribution is A set per coder/)).toBeNull();
    fireEvent.click(way(/By a link/));
    expect(
      screen.getByText(/The unit distribution is A set per coder\. A set per coder needs coders who sign in/),
    ).toBeTruthy();
  });
});

describe("turning sign-in on while coders joined without signing in", () => {
  const asked = change();

  /** Saves sign-in on a study coders joined by a link; the server asks about them. */
  function turnOn() {
    const updateStudy = section({ join: { signIn: false } }, { refuse: asksAbout(asked) });
    open();
    fireEvent.click(way(/Sign in by email/));
    fireEvent.click(save());
    return updateStudy;
  }
  const question = () => screen.findByRole("dialog", { name: "Coders who joined without signing in" });

  it("asks what happens to them: who can continue, who finished, Keep or Block (the default)", async () => {
    turnOn();
    const dialog = within(await question());
    expect(dialog.getByText(/6 coders can still continue \(2 of them finished, but can reopen\)\./)).toBeTruthy();
    expect(dialog.getByText("14 coders finished: nothing changes for them.")).toBeTruthy();
    expect(dialog.getByText(/they continue as they were/)).toBeTruthy();
    expect(dialog.getByText(/they can't continue; their answers stay; you can undo it per coder/)).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "Move" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(dialog.getByRole("button", { name: "Block" })));
  });

  it("saves again with the choice", async () => {
    const updateStudy = turnOn();
    fireEvent.click(within(await question()).getByRole("button", { name: "Keep" }));
    await saved(updateStudy, { signIn: true }, { existingCoders: "keep" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("Block saves the message blocked coders see, written under it", async () => {
    const updateStudy = turnOn();
    const dialog = within(await question());
    const message = dialog.getByRole<HTMLTextAreaElement>("textbox", { name: "What blocked coders see" });
    expect(message.value).toBe("You can't continue in this study. Your answers are saved.");
    fireEvent.change(message, { target: { value: "This study moved to sign-in. Thank you!" } });
    fireEvent.click(dialog.getByRole("button", { name: "Block" }));
    await saved(
      updateStudy,
      { signIn: true },
      { existingCoders: "block", blockMessage: "This study moved to sign-in. Thank you!" },
    );
  });

  it("Cancel saves nothing, and leaves the form open", async () => {
    const updateStudy = turnOn();
    fireEvent.click(within(await question()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Coders who joined/ })).toBeNull());
    expect(screen.getByRole("dialog", { name: "How coders join" })).toBeTruthy();
    expect(updateStudy).toHaveBeenCalledTimes(1);
    expect(updateStudy.mock.calls[0]![1]).not.toHaveProperty("existingCoders");
  });

  it("shows the stored answer under the setting", () => {
    section({ join: { signIn: true } }, { changes: { join: change({ choice: "block" }), distribution: null } });
    expect(screen.getByText("At the next deploy: 6 coders are blocked.")).toBeTruthy();
    cleanup();
    section({ join: { signIn: true } }, { changes: { join: change({ choice: "keep" }), distribution: null } });
    expect(screen.getByText("At the next deploy: 6 coders who joined without signing in can continue.")).toBeTruthy();
  });

  it("a change nobody answered yet can be answered from the line", async () => {
    const updateStudy = section({ join: { signIn: true } }, { changes: { join: asked, distribution: null } });
    expect(screen.getByText(/This affects 6 coders who can still continue/)).toBeTruthy();
    open("Choose");
    fireEvent.click(within(await question()).getByRole("button", { name: "Block" }));
    await saved(updateStudy, { signIn: true }, { existingCoders: "block" });
  });
});

describe("making a study", () => {
  it("asks for its name only: how coders join is chosen on the Coders page", async () => {
    const createStudy = vi.fn(async (body: StudyWrite) => study({ name: body.name }));
    const onCreated = vi.fn();
    withCache(<CreateStudyDialog client={clientWith({ createStudy })} onClose={() => {}} onCreated={onCreated} />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Coding news" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Study" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(createStudy).toHaveBeenCalledWith({ name: "Coding news", archived: false });
  });
});
