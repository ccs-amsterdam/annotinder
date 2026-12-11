// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CoderResponse, CodersCreate, SetGroupWrite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SetPerCoderForm } from "./SetPerCoderForm";

afterEach(cleanup);

const STUDY = ["admin", "study", 1];
const anna = { coder: "c1", joinedBy: "invited", email: "anna@uni.nl", name: "Anna" } as CoderResponse;

/** The form with these units and the coder anna, and a client that saves. */
function form(unitIds: number[]) {
  const createCoders = vi.fn(async (body: CodersCreate) => ({
    coders: body.coders.map((c, i) => ({ ...c, coder: `new${i}`, joinedBy: "invited" })),
  }));
  const putSetGroup = vi.fn(async (_group: string, body: SetGroupWrite) => body);
  const coderList = { coders: [anna], unassigned: { live: null, draft: 0 } };
  const listCoders = async () => coderList;
  const listSetGroups = async () => [];
  const listCoderUnits = async () => ({ coders: [] });
  const client = new Proxy(
    { studyId: 1, createCoders, putSetGroup, listCoders, listSetGroups, listCoderUnits } as Record<string, unknown>,
    {
      get: (t, k: string) => (k in t ? t[k] : () => new Promise(() => {})),
    },
  ) as unknown as ResearcherApi;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  queryClient.setQueryData(
    [...STUDY, "units"],
    unitIds.map((id) => ({ id })),
  );
  queryClient.setQueryData([...STUDY, "sets", "draft"], []);
  queryClient.setQueryData([...STUDY, "coders"], coderList);
  queryClient.setQueryData([...STUDY, "coders", "units"], { coders: [] });
  const onOpenUnits = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <SetPerCoderForm client={client} onOpenUnits={onOpenUnits} />
    </QueryClientProvider>,
  );
  return { createCoders, putSetGroup, onOpenUnits };
}

describe("A set per coder", () => {
  it("starts with the study's coders; a new address makes a coder, and the units are divided over both", async () => {
    const { createCoders, putSetGroup } = form([1, 2, 3, 4]);
    const text = screen.getByRole<HTMLTextAreaElement>("textbox");
    expect(text.value).toBe("anna@uni.nl");
    fireEvent.change(text, { target: { value: "anna@uni.nl\nbob@uni.nl, Bob" } });
    expect(screen.getByText("2 coders, 1 new")).toBeTruthy();
    expect(screen.getByText(/2 coders, each with 2 units/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save the sets" }));
    await waitFor(() => expect(putSetGroup).toHaveBeenCalled());
    expect(createCoders).toHaveBeenCalledWith({ coders: [{ email: "bob@uni.nl", name: "Bob" }] });
    const [group, body] = putSetGroup.mock.calls[0];
    expect(group).toBe("coder_set");
    expect(body.sets.map((s) => [s.name, s.unitIds.length])).toEqual([
      ["c1", 2],
      ["new0", 2],
    ]);
    expect(await screen.findByText("Saved; deploy to apply it.")).toBeTruthy();
  });

  it("says what is wrong, and can't save then", () => {
    form([1, 2]);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Coders per unit" }), { target: { value: "2" } });
    expect(screen.getByText("Coders per unit can be at most 1, the number of coders.")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save the sets" }).disabled).toBe(true);
  });

  it("without units, points to the Units page", () => {
    const { onOpenUnits } = form([]);
    fireEvent.click(screen.getByRole("button", { name: "Upload units on the Units page" }));
    expect(onOpenUnits).toHaveBeenCalled();
  });
});
