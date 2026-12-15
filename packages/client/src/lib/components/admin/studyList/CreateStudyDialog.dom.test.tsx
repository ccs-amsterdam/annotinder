// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { DEFAULT_STUDY_SECURITY, type StudyCreate } from "@annotinder/contracts";
import { clientWith, study, withCache } from "../coders/codersPageFixtures";
import { CreateStudyDialog } from "./CreateStudyDialog";

afterEach(cleanup);

/** The dialog, with a client that makes the study. */
function dialog() {
  const createStudy = vi.fn(async (body: StudyCreate) => study({ name: body.name }));
  const onCreated = vi.fn();
  withCache(<CreateStudyDialog client={clientWith({ createStudy })} onClose={() => {}} onCreated={onCreated} />);
  return { createStudy, onCreated };
}

const radio = (name: RegExp) => screen.getByRole<HTMLInputElement>("radio", { name });
const create = () => screen.getByRole<HTMLButtonElement>("button", { name: "Create study" });

describe("making a study", () => {
  it("asks its name, how coders join and how they get units, and what can change later", async () => {
    const { createStudy, onCreated } = dialog();
    expect(screen.getAllByText(/You can change this later in Settings/)).toHaveLength(2);
    expect(screen.getByText(/Once coders are in, they keep their way/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Coding news" } });
    expect(create().disabled).toBe(true);
    fireEvent.click(radio(/Sign in by email/));
    expect(radio(/All units/).checked).toBe(true);
    fireEvent.click(radio(/A set per coder/));
    fireEvent.click(create());
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(createStudy).toHaveBeenCalledWith({
      name: "Coding news",
      archived: false,
      join: { signIn: true },
      distribution: { mode: "own" },
      security: DEFAULT_STUDY_SECURITY,
    });
  });

  it("a set per coder needs coders who sign in", () => {
    dialog();
    fireEvent.click(radio(/By a link/));
    expect(radio(/A set per coder/).disabled).toBe(true);
    expect(screen.getByText(/A set per coder needs coders who sign in/)).toBeTruthy();
  });

  it("units that still need coders start with one coder per unit, their numbers on the Coders page", async () => {
    const { createStudy } = dialog();
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Crowd" } });
    fireEvent.click(radio(/By a link/));
    fireEvent.click(radio(/Units that still need coders/));
    expect(screen.getByText(/on the Coders page/)).toBeTruthy();
    expect(screen.queryByLabelText("Coders per unit")).toBeNull();
    fireEvent.click(create());
    await waitFor(() =>
      expect(createStudy).toHaveBeenCalledWith({
        name: "Crowd",
        archived: false,
        join: { signIn: false },
        distribution: { mode: "divided", divide: { codersPerUnit: { min: 1 } } },
        security: DEFAULT_STUDY_SECURITY,
      }),
    );
  });

  it("asks for extra security last: off, or a recent sign-in with a second factor", async () => {
    const { createStudy } = dialog();
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Interviews" } });
    fireEvent.click(radio(/Sign in by email/));
    const extra = screen.getByRole<HTMLInputElement>("checkbox", { name: /Extra security for sensitive actions/ });
    expect(extra.checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "About extra security" }));
    expect(screen.getByText(/you sign in again, with a second factor/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "More in help" })).toBeTruthy();
    expect(extra.checked).toBe(false);
    fireEvent.click(extra);
    fireEvent.click(create());
    await waitFor(() =>
      expect(createStudy).toHaveBeenCalledWith(
        expect.objectContaining({ security: { stepUp: true, secondFactor: true } }),
      ),
    );
  });
});
