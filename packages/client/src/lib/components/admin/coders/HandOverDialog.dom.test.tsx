// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CoderResponse, SetGroupWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { HandOverDialog } from "./HandOverDialog";

// Giving a coder's units to other coders: move or copy, to an existing or a new coder.

afterEach(cleanup);

const coders = [
  { coder: "aaaa2222", joinedBy: "invited", pseudonym: "heron", name: "Anna" },
  { coder: "bbbb3333", joinedBy: "invited", pseudonym: "fox", name: "Bob" },
] as CoderResponse[];

function renderDialog(client: Partial<ResearcherApi> = {}) {
  const putSetGroup = vi.fn(async (_group: string, body: SetGroupWrite) => ({ name: "coder_set", sets: body.sets }));
  const onClose = vi.fn();
  const stub = {
    studyId: 1,
    listSetGroups: async () => [
      {
        name: "coder_set",
        sets: [
          { name: "aaaa2222", unitIds: [1, 2, 3], ordered: false },
          { name: "bbbb3333", unitIds: [4], ordered: false },
        ],
      },
    ],
    listCoderUnits: async () => ({ coders: [{ coder: "aaaa2222", coded: [1], served: [] }] }),
    putSetGroup,
    ...client,
  } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HandOverDialog client={stub} coder={coders[0]!} coders={coders} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { putSetGroup, onClose };
}

describe("giving a coder's units", () => {
  it("moves the units they haven't coded to the other coders", async () => {
    const { putSetGroup, onClose } = renderDialog();
    fireEvent.click(await screen.findByRole("button", { name: "Move 2 units" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(putSetGroup.mock.lastCall![1].sets).toEqual([
      { name: "aaaa2222", unitIds: [1], ordered: false },
      { name: "bbbb3333", unitIds: [4, 3, 2], ordered: false },
    ]);
  });

  it("says which other coders also have the units: moving leaves theirs", async () => {
    const createCoders = vi.fn(async () => ({ coders: [{ ...coders[1]!, coder: "cccc4444", name: "Cleo" }] }));
    const listSetGroups = async () => [
      {
        name: "coder_set" as const,
        sets: [
          { name: "aaaa2222", unitIds: [1, 2, 3], ordered: false },
          { name: "bbbb3333", unitIds: [3, 4], ordered: false },
        ],
      },
    ];
    const { putSetGroup } = renderDialog({ listSetGroups, createCoders });
    expect(await screen.findByText("Also in: Bob (1 unit). They keep these units.")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "new" } });
    fireEvent.change(screen.getByLabelText("Email address of the new coder"), { target: { value: "cleo@uni.nl" } });
    fireEvent.click(screen.getByRole("button", { name: "Move 2 units" }));
    await waitFor(() => expect(putSetGroup).toHaveBeenCalled());
    expect(putSetGroup.mock.lastCall![1].sets).toEqual([
      { name: "aaaa2222", unitIds: [1], ordered: false },
      { name: "bbbb3333", unitIds: [3, 4], ordered: false },
      { name: "cccc4444", unitIds: [2, 3], ordered: false },
    ]);
  });

  it("copies all their units to a new coder, made first", async () => {
    const createCoders = vi.fn(async () => ({ coders: [{ ...coders[1]!, coder: "cccc4444", name: "Cleo" }] }));
    const { putSetGroup } = renderDialog({ createCoders });
    fireEvent.click(await screen.findByLabelText(/Copy all their 3 units/));
    fireEvent.change(screen.getByLabelText("Email address of the new coder"), { target: { value: "cleo@uni.nl" } });
    fireEvent.change(screen.getByLabelText("Name of the new coder"), { target: { value: "Cleo" } });
    fireEvent.click(screen.getByRole("button", { name: "Copy 3 units" }));
    await waitFor(() => expect(putSetGroup).toHaveBeenCalled());
    expect(createCoders).toHaveBeenCalledWith({ coders: [{ email: "cleo@uni.nl", name: "Cleo" }] });
    expect(putSetGroup.mock.lastCall![1].sets).toEqual([
      { name: "aaaa2222", unitIds: [1, 2, 3], ordered: false },
      { name: "bbbb3333", unitIds: [4], ordered: false },
      { name: "cccc4444", unitIds: [1, 2, 3], ordered: false },
    ]);
  });
});
