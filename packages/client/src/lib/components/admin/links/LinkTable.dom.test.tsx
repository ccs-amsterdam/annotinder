// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LinkResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { LinkTable } from "./LinkTable";

afterEach(cleanup);

const link = (id: number, changes: Partial<LinkResponse> = {}): LinkResponse => ({
  id,
  studyId: 1,
  label: `Link ${id}`,
  distribution: "all",
  secret: `s${id}`,
  uses: 0,
  created: new Date("2026-01-01"),
  revokedAt: null,
  retiredAt: null,
  ...changes,
});

function table(links: LinkResponse[]) {
  const client = {
    studyId: 1,
    revokeLink: vi.fn(async () => undefined),
    reopenLink: vi.fn(async () => undefined),
    renewLinkSecret: vi.fn(async () => undefined),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <LinkTable
          client={client as unknown as ResearcherApi}
          links={links}
          linkOf={(l) => `/code/x?link=${l.secret}`}
        />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return client;
}

/** The menu of a link's row, opened from its "⋯" button. */
function menu(label: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: `Actions for ${label}` }), { key: "Enter" });
  return within(screen.getByRole("menu"));
}
const items = (label: string) =>
  menu(label)
    .getAllByRole("menuitem")
    .map((item) => item.textContent);

describe("the links table", () => {
  it("an open link's menu: a new link and revoking; a revoked one's: reopening", () => {
    table([link(1), link(2, { revokedAt: new Date() })]);
    expect(items("Link 1")).toEqual(["New link…", "Revoke…"]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(items("Link 2")).toEqual(["New link…", "Reopen"]);
  });

  it("revokes after asking; reopens at once", async () => {
    const client = table([link(1), link(2, { revokedAt: new Date() })]);
    fireEvent.click(menu("Link 1").getByRole("menuitem", { name: "Revoke…" }));
    const dialog = within(await screen.findByRole("dialog", { name: 'Revoke "Link 1"?' }));
    fireEvent.click(dialog.getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(client.revokeLink).toHaveBeenCalledWith(1));
    fireEvent.click(menu("Link 2").getByRole("menuitem", { name: "Reopen" }));
    await waitFor(() => expect(client.reopenLink).toHaveBeenCalledWith(2));
  });

  it("opens the menu on a right-click on the row, and keeps copying the link on the row", () => {
    table([link(1)]);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    fireEvent.contextMenu(screen.getByText("Link 1").closest("tr")!);
    expect(screen.getByRole("menuitem", { name: "New link…" })).toBeTruthy();
  });
});
