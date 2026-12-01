// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ApiKeyResponse, ApiKeyWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { ApiKeysSection } from "./ApiKeysSection";

afterEach(cleanup);

const KEYS: ApiKeyResponse[] = [
  {
    id: 1,
    label: "Claude",
    prefix: "atk_abcdef",
    scopes: ["studies:read", "studies:write"],
    expiresAt: new Date("2099-01-01"),
    client: "Claude",
    created: new Date(),
    lastUsed: null,
    revokedAt: null,
  },
];

function fakeClient() {
  const createApiKey = vi.fn(async (body: ApiKeyWrite) => ({
    ...KEYS[0]!,
    ...body,
    id: 2,
    client: null,
    key: "atk_new",
  }));
  const client = { listApiKeys: async () => KEYS, createApiKey, revokeApiKey: vi.fn() } as unknown as ResearcherApi;
  return { client, createApiKey };
}

describe("the API keys on the Sessions and API keys page", () => {
  it("makes a key with the chosen scopes and expiry, and shows it once", async () => {
    const { client, createApiKey } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    // Reading studies and their data, for 90 days, by default
    const box = (label: string) => screen.getByText(label).closest("label")!.querySelector("input")!;
    expect(box("Read studies").checked).toBe(true);
    expect(box("Read data").checked).toBe(true);
    expect(box("Edit studies").checked).toBe(false);
    expect(box("Coders' personal data").checked).toBe(false);
    fireEvent.click(box("Read data"));
    fireEvent.click(box("Edit studies"));
    fireEvent.change(screen.getByLabelText("Label"), { target: { value: "laptop" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "never" } });
    fireEvent.click(screen.getByText("Create"));
    await waitFor(() =>
      expect(createApiKey).toHaveBeenCalledWith({
        label: "laptop",
        scopes: ["studies:read", "studies:write"],
        expiresInDays: null,
      }),
    );
    expect(await screen.findByText("atk_new")).toBeTruthy();
  });

  it("lists each key's scopes, the assistant it was made for, and its expiry", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={null} />);
    expect(await screen.findByText(/Read studies, Edit studies · Claude, via OAuth/)).toBeTruthy();
    expect(screen.getByText(/expires .* · last used never/)).toBeTruthy();
  });

  it("needs a login with a second factor to create or revoke keys", async () => {
    const { client } = fakeClient();
    render(<ApiKeysSection client={client} secondFactorNote={<p>Set one up</p>} />);
    expect(await screen.findByText("Set one up")).toBeTruthy();
    expect((screen.getByText("Create").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Revoke").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
