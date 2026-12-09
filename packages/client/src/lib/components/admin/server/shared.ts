import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminListQuery, Limits } from "@annotinder/contracts";
import type { ServerApi } from "../../../api/serverApi";
import type { ListPage } from "../../../api/httpResearcherApi";
import { usePagedList } from "../../../admin/usePagedList";

// Shared by the server admin's pages (ServerAdmin.tsx).

export const selectClass = "h-8 rounded-md border border-input bg-background px-2 text-xs";

/** A user's or plan's limits, as the forms list them. */
export const LIMITS: { key: keyof Limits; label: string }[] = [
  { key: "studies", label: "Studies" },
  { key: "unitsPerStudy", label: "Units per study" },
  { key: "units", label: "Units in all studies" },
  { key: "codersPerStudy", label: "Coders per study" },
  { key: "answersPerStudy", label: "Answers per study" },
];

export const limitText = (v: number | null | undefined) => (v == null ? "no limit" : v.toLocaleString());

/** One of the admin's long lists (users, studies, the log): the items that match `q`, a page at a time (`usePagedList`). */
export function useAdminList<K extends string, T>(
  name: string,
  q: string,
  key: K,
  load: (query: AdminListQuery) => Promise<ListPage<K, T>>,
) {
  return usePagedList(["admin", "server", name, q], key, (after) => load({ q, after }));
}

/** The plans. */
export function usePlans(server: ServerApi) {
  return useQuery({ queryKey: ["admin", "server", "plans"], queryFn: () => server.listPlans() });
}

/** Refreshes everything on the server admin's page (after a change). */
export function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["admin", "server"] });
}
