// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { Connection } from "@annotinder/contracts";
import { clientWith, withCache } from "../coders/codersPageFixtures";
import { ConnectionsPage } from "./ConnectionsPage";

afterEach(cleanup);

const connection = (userId: number, changes: Partial<Connection> = {}): Connection => ({
  userId,
  name: null,
  email: null,
  studies: 1,
  researcher: false,
  tags: [],
  ...changes,
});

const connections = [
  connection(4, { name: "Anna", email: "anna@uni.nl", studies: 2, tags: ["good"] }),
  connection(5, { researcher: true }),
];

function page(putConnectionTags = vi.fn(async (_id: number, tags: string[]) => tags)) {
  const client = clientWith({ listConnections: async () => connections, putConnectionTags });
  withCache(<ConnectionsPage client={client} onBack={() => {}} />);
  return putConnectionTags;
}

describe("the Connections page", () => {
  it("shows a name and address where visible, else the user id, with the studies shared", async () => {
    page();
    expect(await screen.findByText("Anna")).toBeTruthy();
    expect(screen.getByText("anna@uni.nl")).toBeTruthy();
    expect(screen.getByText("2 studies together")).toBeTruthy();
    expect(screen.getByText("User 5")).toBeTruthy();
    expect(screen.getByText("researcher")).toBeTruthy();
  });

  it("searches, and filters by a tag", async () => {
    page();
    await screen.findByText("Anna");
    fireEvent.click(screen.getByRole("button", { name: "good" }));
    expect(screen.queryByText("User 5")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "good" }));
    fireEvent.change(screen.getByLabelText("Search connections"), { target: { value: "5" } });
    expect(screen.queryByText("Anna")).toBeNull();
    expect(screen.getByText("User 5")).toBeTruthy();
  });

  it("adds and removes the user's own tags", async () => {
    const put = page();
    const input = await screen.findByLabelText("Add a tag for user 5");
    fireEvent.change(input, { target: { value: "  coder pool " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(put).toHaveBeenCalledWith(5, ["coder pool"]));
    fireEvent.click(screen.getByRole("button", { name: "Remove tag good" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith(4, []));
  });
});
