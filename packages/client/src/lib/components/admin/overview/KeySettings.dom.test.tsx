// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  AI_RESULTS_STATEMENT,
  API_SCOPES,
  type StudyKeySettings,
  type StudyKeySettingsWrite,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KeySettings } from "./KeySettings";

// The study's "API and MCP keys" settings: what keys may do here, and AI
// access to the study's data, allowed only by ticking the statement.

afterEach(cleanup);

function renderSettings(settings: StudyKeySettings) {
  const putStudyKeySettings = vi.fn(async (_id: number, body: StudyKeySettingsWrite) => ({
    keyScopes: body.keyScopes ?? settings.keyScopes,
    aiResults: body.aiResults ? { at: new Date("2026-11-30"), by: "jane@uni.nl" } : null,
  }));
  const client = {
    studyId: 4,
    getStudyKeySettings: async () => settings,
    putStudyKeySettings,
    listStudyKeys: async () => [],
  } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <KeySettings client={client} />
    </QueryClientProvider>,
  );
  return { putStudyKeySettings };
}

const box = (text: string) => screen.getByText(text).closest("label")!.querySelector("input")!;

describe("a study's key settings", () => {
  it("narrows the scopes keys may use in the study", async () => {
    const { putStudyKeySettings } = renderSettings({ keyScopes: [...API_SCOPES], aiResults: null });
    await screen.findByText("In this study, keys may at most");
    fireEvent.click(box("Deploy"));
    await waitFor(() =>
      expect(putStudyKeySettings).toHaveBeenCalledWith(4, {
        keyScopes: ["studies:read", "studies:write", "results:read", "coders:details"],
      }),
    );
  });

  it("allows AI access to the data only with the statement ticked, and shows who allowed it", async () => {
    const { putStudyKeySettings } = renderSettings({ keyScopes: [...API_SCOPES], aiResults: null });
    const allow = (await screen.findByText("Allow AI access")).closest("button")!;
    expect(allow.disabled).toBe(true);
    fireEvent.click(box(AI_RESULTS_STATEMENT));
    fireEvent.click(allow);
    await waitFor(() => expect(putStudyKeySettings).toHaveBeenCalledWith(4, { aiResults: true, confirmed: true }));
    expect(await screen.findByText(/allowed by jane@uni.nl on/)).toBeTruthy();
    fireEvent.click(screen.getByText("Turn off"));
    await waitFor(() => expect(putStudyKeySettings).toHaveBeenLastCalledWith(4, { aiResults: false }));
    expect(await screen.findByText("Allow AI access")).toBeTruthy();
  });
});
