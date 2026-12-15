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
  it("asks its name and who its coders are, which can't change later", async () => {
    const { createStudy, onCreated } = dialog();
    expect(screen.getByText(/This can't change later: to change it, copy the study/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Coding news" } });
    expect(create().disabled).toBe(true);
    fireEvent.click(radio(/A team/));
    fireEvent.click(create());
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(createStudy).toHaveBeenCalledWith({
      name: "Coding news",
      archived: false,
      kind: "team",
      security: DEFAULT_STUDY_SECURITY,
    });
  });

  it("asks nothing about how coders get units (the Coders page does)", () => {
    dialog();
    expect(screen.queryByRole("radio", { name: /units/ })).toBeNull();
    expect(screen.getByRole("radio", { name: /A crowd/ })).toBeTruthy();
  });

  it("asks for extra security last: off, or a recent sign-in with a second factor", async () => {
    const { createStudy } = dialog();
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Interviews" } });
    fireEvent.click(radio(/A crowd/));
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
