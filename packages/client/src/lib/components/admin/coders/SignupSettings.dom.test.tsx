// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_CODER_SIGNUP, type StudyResponse, type StudyWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SignupSettings } from "./SignupSettings";

// Sign-up and sets handed out as coders come: a study setting, saved with the study.

afterEach(cleanup);

const study: StudyResponse = {
  id: 1,
  publicId: "abcdefghijkl",
  name: "News",
  archived: false,
  coderKind: "expert",
  created: new Date(0),
  reopenMinutes: null,
  redirectUrls: {},
  coderSignup: DEFAULT_CODER_SIGNUP,
};

describe("SignupSettings", () => {
  it("saves sign-up with its domain and maximum, and the idle hours once switched on", async () => {
    const updateStudy = vi.fn(async (_id: number, body: StudyWrite) => ({ ...study, ...body }) as StudyResponse);
    const client = { studyId: 1, getStudy: vi.fn(async () => study), updateStudy } as unknown as ResearcherApi;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SignupSettings client={client} />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByLabelText(/Let coders sign themselves up/));
    fireEvent.change(screen.getByLabelText("Email domain"), { target: { value: " Uni.NL" } });
    fireEvent.change(screen.getByLabelText("Most coders"), { target: { value: "20" } });
    // Giving sets back is off until switched on
    expect(screen.queryByLabelText("Hours")).toBeNull();
    fireEvent.click(screen.getByLabelText(/Give back sets coders don't start/));
    fireEvent.change(screen.getByLabelText("Hours"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateStudy).toHaveBeenCalledWith(1, {
        name: "News",
        coderSignup: { open: true, emailDomain: "uni.nl", maxCoders: 20, moreSets: false, idleHours: 24 },
      }),
    );
  });
});
