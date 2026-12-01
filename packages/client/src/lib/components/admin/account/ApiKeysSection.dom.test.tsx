// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ApiKeyEdit, ApiKeyResponse, ApiKeyWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { ApiKeysSection } from "./ApiKeysSection";

afterEach(cleanup);

const MCP_KEY: ApiKeyResponse = {
  id: 1,
  label: "Claude",
  prefix: "atk_abcdef",
  scopes: ["studies:read", "studies:write"],
  studies: null,
  expiresAt: new Date("2099-01-01"),
  client: "Claude",
  created: new Date(),
  lastUsed: null,
  revokedAt: null,
};
const API_KEY: ApiKeyResponse = { ...MCP_KEY, id: 2, label: "R scripts", client: null, studies: [7] };

function fakeClient() {
  const createApiKey = vi.fn(async (body: ApiKeyWrite) => ({
    ...MCP_KEY,
    ...body,
    studies: body.studies ?? null,
    id: 3,
    client: null,
    key: "atk_new",
  }));
  const editApiKey = vi.fn(async (id: number, body: ApiKeyEdit) => ({ ...API_KEY, ...body, id }));
  const client = {
    listApiKeys: async () => [MCP_KEY, API_KEY],
    listStudies: async () => [
      { id: 7, name: "Pilot" },
      { id: 8, name: "Main" },
    ],
    createApiKey,
    editApiKey,
    revokeApiKey: vi.fn(),
  } as unknown as ResearcherApi;
  return { client, createApiKey, editApiKey };
}

const box = (label: string, scope: HTMLElement = document.body) =>
  within(scope).getByText(label).closest("label")!.querySelector("input")!;

describe("the API keys on the Sessions and API keys page", () => {
  it("makes a key with the chosen scopes, studies and expiry, and shows it once", async () => {
    const { client, createApiKey } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    await screen.findByText("R scripts");
    // Reading studies and their data, in every study, for 90 days, by default
    expect(box("Read studies").checked).toBe(true);
    expect(box("Read data").checked).toBe(true);
    expect(box("Edit studies").checked).toBe(false);
    expect(box("Coders' personal data").checked).toBe(false);
    expect(box("every study you have a role in, also new ones").checked).toBe(true);
    fireEvent.click(box("Read data"));
    fireEvent.click(box("Edit studies"));
    fireEvent.click(box("only these studies (it can't create studies)"));
    fireEvent.click(await screen.findByLabelText("Main"));
    fireEvent.change(screen.getByLabelText("Label"), { target: { value: "laptop" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "never" } });
    fireEvent.click(screen.getByText("Create"));
    await waitFor(() =>
      expect(createApiKey).toHaveBeenCalledWith({
        label: "laptop",
        scopes: ["studies:read", "studies:write"],
        studies: [8],
        expiresInDays: null,
      }),
    );
    expect(await screen.findByText("atk_new")).toBeTruthy();
  });

  it("ticks Read data with coders' personal data, which needs it", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    fireEvent.click(box("Read data"));
    fireEvent.click(box("Coders' personal data"));
    expect(box("Read data").checked).toBe(true);
    fireEvent.click(box("Read data"));
    expect(box("Coders' personal data").checked).toBe(false);
  });

  it("lists each key's kind, scopes, studies and expiry", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    expect(await screen.findByText(/Read studies, Edit studies · MCP key for Claude/)).toBeTruthy();
    expect(screen.getByText(/Read studies, Edit studies · API key/)).toBeTruthy();
    expect(screen.getByText("In all studies")).toBeTruthy();
    expect(await screen.findByText("In Pilot")).toBeTruthy();
    expect(screen.getAllByText(/expires .* · last used never/)).toHaveLength(2);
  });

  it("edits an API key's scopes and studies", async () => {
    const { client, editApiKey } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    const row = (await screen.findByText("R scripts")).closest("li")!;
    fireEvent.click(within(row).getByText("Edit"));
    fireEvent.click(box("Deploy", row));
    fireEvent.click(await within(row).findByLabelText("Main"));
    fireEvent.click(within(row).getByText("Save"));
    await waitFor(() =>
      expect(editApiKey).toHaveBeenCalledWith(2, {
        scopes: ["studies:read", "studies:write", "studies:deploy"],
        studies: [7, 8],
      }),
    );
  });

  it("an MCP key only loses scopes: the editor offers no others", async () => {
    const { client, editApiKey } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    const row = (await screen.findByText("Claude", { selector: ".font-medium" })).closest("li")!;
    fireEvent.click(within(row).getByText("Edit"));
    expect(within(row).getByText(/can only lose scopes and studies/)).toBeTruthy();
    expect(within(row).queryByText("Deploy")).toBeNull();
    fireEvent.click(box("Edit studies", row));
    fireEvent.click(within(row).getByText("Save"));
    await waitFor(() => expect(editApiKey).toHaveBeenCalledWith(1, { scopes: ["studies:read"], studies: null }));
  });

  it("needs a login with a second factor to create or revoke keys", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={<p>Set one up</p>} />);
    expect(await screen.findByText("Set one up")).toBeTruthy();
    expect((screen.getByText("Create").closest("button") as HTMLButtonElement).disabled).toBe(true);
    for (const revoke of screen.getAllByText("Revoke"))
      expect((revoke.closest("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
