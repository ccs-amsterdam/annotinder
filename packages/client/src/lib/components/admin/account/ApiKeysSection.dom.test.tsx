// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ApiKeyEdit, ApiKeyListed, ApiKeyWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { ApiKeysSection } from "./ApiKeysSection";

afterEach(cleanup);

/** The last 7 days, oldest first: requests per day. */
const usage = (requests: number[]) =>
  requests.map((n, i) => ({ day: `2026-11-2${i}`, requests: n, writes: Math.floor(n / 10) }));

const MCP_KEY: ApiKeyListed = {
  id: 1,
  label: "Claude",
  prefix: "atk_abcdef",
  scopes: ["studies:read", "studies:write"],
  studies: null,
  expiresAt: new Date("2099-01-01"),
  audience: "mcp",
  client: "Claude",
  created: new Date(),
  lastUsed: null,
  revokedAt: null,
  usage: usage([0, 0, 0, 0, 0, 0, 0]),
  lastAddress: null,
};
const API_KEY: ApiKeyListed = {
  ...MCP_KEY,
  id: 2,
  label: "R scripts",
  audience: "api",
  client: null,
  studies: [7],
  lastUsed: new Date(),
  usage: usage([0, 1000, 0, 200, 0, 30, 10]),
  lastAddress: "145.1.2.3",
};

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
  it("shows each key's activity of the last 7 days, and where it was last used from", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    const rKey = within((await screen.findByText("R scripts")).closest("li")!);
    expect(rKey.getByText(/Used on 4 of the last 7 days · 1,240 requests, 124 writes/)).toBeTruthy();
    expect(rKey.getByText(/from 145\.1\.2\.3/)).toBeTruthy();
    const mcpKey = within(screen.getAllByRole("listitem")[0]!);
    expect(mcpKey.getByText(/Not used in the last 7 days/)).toBeTruthy();
  });

  it("makes a key with the chosen scopes, studies and expiry, and shows it once", async () => {
    const { client, createApiKey } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    await screen.findByText("R scripts");
    fireEvent.click(screen.getByText("New API key"));
    // Reading studies and their data, in every study, for 90 days, by default
    expect(box("Read studies").checked).toBe(true);
    expect(box("Read answers").checked).toBe(true);
    expect(box("Edit studies").checked).toBe(false);
    expect(box("Coders' personal data").checked).toBe(false);
    expect(box("every study you have a role in, also new ones").checked).toBe(true);
    fireEvent.click(box("Read answers"));
    fireEvent.click(box("Edit studies"));
    fireEvent.click(box("only these studies (and ones it creates)"));
    fireEvent.click(await screen.findByLabelText("Main"));
    fireEvent.change(screen.getByLabelText("Label"), { target: { value: "laptop" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "never" } });
    fireEvent.click(screen.getByText("Create key"));
    await waitFor(() =>
      expect(createApiKey).toHaveBeenCalledWith({
        label: "laptop",
        scopes: ["studies:read", "studies:write"],
        studies: [8],
        expiresInDays: null,
      }),
    );
    expect(await screen.findByText("atk_new")).toBeTruthy();
    expect(screen.getByText(/won't be shown again/)).toBeTruthy();
    fireEvent.click(screen.getByText("Done"));
    await waitFor(() => expect(screen.queryByText("atk_new")).toBeNull());
  });

  it("ticks Read answers with coders' personal data, which needs it", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    fireEvent.click(await screen.findByText("New API key"));
    fireEvent.click(box("Read answers"));
    fireEvent.click(box("Coders' personal data"));
    expect(box("Read answers").checked).toBe(true);
    fireEvent.click(box("Read answers"));
    expect(box("Coders' personal data").checked).toBe(false);
  });

  it("lists each key's kind, scopes, studies and expiry", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    expect(await screen.findByText(/Read studies, Edit studies · MCP key for Claude/)).toBeTruthy();
    expect(screen.getByText(/Read studies, Edit studies · API key/)).toBeTruthy();
    expect(screen.getByText("In all studies")).toBeTruthy();
    expect(await screen.findByText("In Pilot")).toBeTruthy();
    expect(screen.getAllByText(/expires .* · last used never/)).toHaveLength(1);
    expect(screen.getAllByText(/expires .* · last used .* from 145\.1\.2\.3/)).toHaveLength(1);
  });

  it("edits an API key's scopes and studies", async () => {
    const { client, editApiKey } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    const row = (await screen.findByText("R scripts")).closest("li")!;
    fireEvent.click(within(row).getByText("Edit"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(box("Deploy", dialog));
    fireEvent.click(await within(dialog).findByLabelText("Main"));
    fireEvent.click(within(dialog).getByText("Save"));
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
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/can only lose scopes and studies/)).toBeTruthy();
    expect(within(dialog).queryByText("Deploy")).toBeNull();
    fireEvent.click(box("Edit studies", dialog));
    fireEvent.click(within(dialog).getByText("Save"));
    await waitFor(() => expect(editApiKey).toHaveBeenCalledWith(1, { scopes: ["studies:read"], studies: null }));
  });

  it("needs a login with a second factor to create or revoke keys", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={<p>Set one up</p>} />);
    expect(await screen.findByText("Set one up")).toBeTruthy();
    expect((screen.getByText("New API key").closest("button") as HTMLButtonElement).disabled).toBe(true);
    for (const revoke of screen.getAllByText("Revoke"))
      expect((revoke.closest("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
