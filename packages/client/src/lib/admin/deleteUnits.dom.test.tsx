// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResearcherApi } from "../api/httpResearcherApi";
import { useDeleteUnitsMutation } from "./queries";

afterEach(cleanup);

describe("deleting units", () => {
  it("asks for the units again also when a delete fails part-way (the ones before it are gone)", async () => {
    const queryClient = new QueryClient();
    const invalidated = vi.spyOn(queryClient, "invalidateQueries");
    const client = {
      studyId: 1,
      deleteUnit: async (id: number) => {
        if (id === 3) throw new Error("coded");
      },
    } as unknown as ResearcherApi;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useDeleteUnitsMutation(client), { wrapper });
    await act(() => result.current.mutateAsync([2, 3]).catch(() => undefined));
    expect(invalidated.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(["admin", "study", 1, "units"]);
  });
});
