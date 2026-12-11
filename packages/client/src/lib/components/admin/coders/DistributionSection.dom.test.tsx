// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Distribution } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { DistributionSection } from "./DistributionSection";

afterEach(cleanup);

const STUDY = ["admin", "study", 1];

/** The section with this draft (deployed or not), and a client that saves the distribution. */
function section(draft: Distribution, deployed: Distribution | null = null) {
  const putDistribution = vi.fn(async (d: Distribution) => ({ draft: d, deployed }));
  const client = new Proxy({ studyId: 1, putDistribution } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : () => new Promise(() => {})),
  }) as unknown as ResearcherApi;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  queryClient.setQueryData([...STUDY, "coders", "distribution"], { draft, deployed });
  queryClient.setQueryData([...STUDY, "deployment"], deployed ? { designVersionId: 1 } : null);
  queryClient.setQueryData([...STUDY, "designVersions"], []);
  render(
    <QueryClientProvider client={queryClient}>
      <DistributionSection client={client} kind="expert" />
    </QueryClientProvider>,
  );
  return putDistribution;
}

describe("the unit distribution on the Coders page", () => {
  it("is one line; Change opens the modes, and Save saves the chosen one", async () => {
    const put = section({ mode: "divided", divide: { priority: "random", codersPerUnit: { min: 2, max: 6 } } });
    expect(screen.getByText("Divided from a shared queue: each unit to 2–6 coders, random")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByLabelText(/A set per coder/));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ mode: "own" }));
  });

  it("a shared queue can't be saved until its order is chosen, and a batch's size set", () => {
    const put = section({ mode: "all" });
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByLabelText(/Divided from a shared queue/));
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
    expect(save.disabled).toBe(true);
    expect(screen.getByText(/Choose the order units are handed out in/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Random, in batches/ }));
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Units in a batch"), { target: { value: "30" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    return waitFor(() =>
      expect(put).toHaveBeenCalledWith({
        mode: "divided",
        divide: { codersPerUnit: { min: 1 }, priority: "batch", batchSize: 30 },
      }),
    );
  });

  it("after deploying, a new mode says what happens to the units", () => {
    section({ mode: "all" }, { mode: "all" });
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.queryByText(/units nobody coded yet/)).toBeNull();
    fireEvent.click(screen.getByLabelText(/A set per coder/));
    expect(screen.getByText(/units nobody coded yet are handed out the new way/)).toBeTruthy();
  });

  it("units by condition: clicking the box explains, and doesn't tick it", () => {
    section({ mode: "all" });
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    const box = screen.getByLabelText<HTMLInputElement>(/Coders see units based on their assigned condition/);
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
    expect(screen.getByText("Units by condition")).toBeTruthy();
  });
});
