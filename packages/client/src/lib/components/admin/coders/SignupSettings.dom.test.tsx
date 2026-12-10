// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_CODER_SIGNUP, type StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SignupSettings } from "./SignupSettings";

const study = {
  id: 7,
  publicId: "abcdefghijkl",
  name: "Study",
  archived: false,
  coderKind: "expert",
  created: new Date(),
  reopenMinutes: null,
  redirectUrls: {},
  coderSignup: DEFAULT_CODER_SIGNUP,
} as StudyResponse;

function renderSettings() {
  const updateStudy = vi.fn(async (_id: number, body: unknown) => ({ ...study, ...(body as object) }));
  const client = { studyId: 7, getStudy: async () => study, updateStudy } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SignupSettings client={client} />
    </QueryClientProvider>,
  );
  return updateStudy;
}

describe("registering coders", () => {
  it("is off; turned on it takes a domain and a maximum, and saves them", async () => {
    const updateStudy = renderSettings();
    fireEvent.click(await screen.findByLabelText(/Allow coders to register themselves/));
    fireEvent.change(screen.getByLabelText("Email domain"), { target: { value: "UNI.nl" } });
    fireEvent.change(screen.getByLabelText("Most coders"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(updateStudy).toHaveBeenCalledWith(7, {
        name: "Study",
        coderSignup: { open: true, emailDomain: "uni.nl", maxCoders: 20 },
      }),
    );
  });
});
