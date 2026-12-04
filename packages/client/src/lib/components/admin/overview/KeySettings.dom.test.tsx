// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  AI_CONSENT_STATEMENTS,
  API_SCOPES,
  consentsOf,
  type StudyKeySettings,
  type StudyKeySettingsWrite,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KeySettings } from "./KeySettings";

// The study's "API and MCP keys" settings: what API keys may do here, and
// the AI policy: a level, and data settings each allowed only by ticking
// its statement.

afterEach(cleanup);

const NEW_STUDY: StudyKeySettings = { keyScopes: [...API_SCOPES], ai: { level: "design", data: [] }, aiConsents: [] };

function renderSettings(settings: StudyKeySettings) {
  let current = settings;
  const putStudyKeySettings = vi.fn(async (_id: number, body: StudyKeySettingsWrite) => {
    const ai = body.ai ?? current.ai;
    const consents = consentsOf(ai);
    current = {
      keyScopes: body.keyScopes ?? current.keyScopes,
      ai,
      aiConsents: consents.map(
        (setting) =>
          current.aiConsents.find((c) => c.setting === setting) ?? {
            setting,
            at: new Date("2026-11-30"),
            by: "jane@uni.nl",
          },
      ),
    };
    return current;
  });
  const client = {
    studyId: 4,
    getStudyKeySettings: async () => current,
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
  it("narrows the scopes API keys may use in the study", async () => {
    const { putStudyKeySettings } = renderSettings(NEW_STUDY);
    await screen.findByText("In this study, API keys (scripts) may at most");
    fireEvent.click(box("Deploy"));
    await waitFor(() =>
      expect(putStudyKeySettings).toHaveBeenCalledWith(4, {
        keyScopes: ["studies:read", "studies:write", "units:read", "results:read", "coders:details"],
      }),
    );
  });

  it("lets AI read answers only with the statement ticked, shows who allowed it, and turns it off at once", async () => {
    const { putStudyKeySettings } = renderSettings(NEW_STUDY);
    fireEvent.click(await screen.findByText("AI can read answers"));
    const allow = screen.getByText("Allow").closest("button")!;
    expect(allow.disabled).toBe(true);
    fireEvent.click(box(AI_CONSENT_STATEMENTS.results));
    fireEvent.click(allow);
    await waitFor(() =>
      expect(putStudyKeySettings).toHaveBeenCalledWith(4, {
        ai: { level: "design", data: ["results"] },
        confirmed: ["results"],
      }),
    );
    expect(await screen.findByText(/Allowed by jane@uni.nl on/)).toBeTruthy();
    fireEvent.click(box("AI can read answers"));
    await waitFor(() => expect(putStudyKeySettings).toHaveBeenLastCalledWith(4, { ai: { level: "design", data: [] } }));
  });

  it("asks only for the new statements; No AI turns the data off and can't read data", async () => {
    const { putStudyKeySettings } = renderSettings({
      ...NEW_STUDY,
      ai: { level: "design", data: ["units"] },
      aiConsents: [{ setting: "units", at: new Date("2026-11-01"), by: "bob@uni.nl" }],
    });
    fireEvent.click(await screen.findByText("AI can also deploy and pause"));
    expect(screen.getByText(AI_CONSENT_STATEMENTS.deploy)).toBeTruthy();
    expect(screen.queryByText(AI_CONSENT_STATEMENTS.units)).toBeNull();
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByText(AI_CONSENT_STATEMENTS.deploy)).toBeNull();

    fireEvent.click(screen.getByText("No AI"));
    await waitFor(() => expect(putStudyKeySettings).toHaveBeenLastCalledWith(4, { ai: { level: "none", data: [] } }));
    await waitFor(() => expect(box("AI can read unit data").disabled).toBe(true));
    expect(box("Coders' personal data: not available for AI").disabled).toBe(true);
  });
});
