// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { StudyWrite } from "@annotinder/contracts";
import { STUDY_KEY, clientWith, study, withCache } from "./coders/codersPageFixtures";
import { StudySettings } from "./StudySettings";

afterEach(cleanup);

const checkbox = (name: RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });

describe("a study's security in Settings", () => {
  it("shows each part, and saves a change with the other settings", async () => {
    const saved = study({ security: { stepUp: true, secondFactor: false } });
    const updateStudy = vi.fn(async (_id: number, body: StudyWrite) => ({ ...saved, ...body }));
    withCache(<StudySettings client={clientWith({ updateStudy, listDesignVersions: async () => [] })} />, [
      [STUDY_KEY, saved],
    ]);
    expect(checkbox(/Sign in again before a sensitive action/).checked).toBe(true);
    const factor = checkbox(/second factor/);
    expect(factor.checked).toBe(false);
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save Changes" });
    expect(save.disabled).toBe(true);

    fireEvent.click(checkbox(/Sign in again before a sensitive action/));
    fireEvent.click(factor);
    fireEvent.click(save);
    await waitFor(() => expect(updateStudy).toHaveBeenCalled());
    expect(updateStudy.mock.calls[0]![1]).toMatchObject({ security: { stepUp: false, secondFactor: true } });
  });
});
