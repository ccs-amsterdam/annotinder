import { keepPreviousData, useInfiniteQuery, type QueryKey } from "@tanstack/react-query";
import type { ListPage } from "../api/httpResearcherApi";

/**
 * A long list the server reads in pages (contracts paging.ts): the items
 * under `key` of each page, read a page at a time (`list.fetchNextPage`,
 * e.g. by `MoreButton`); `load` reads the page after the item `after`.
 * While another list loads (a new search: another `queryKey`), the items
 * found before stay.
 */
export function usePagedList<K extends string, T>(
  queryKey: QueryKey,
  key: K,
  load: (after: number | undefined) => Promise<ListPage<K, T>>,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const list = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.next,
    placeholderData: keepPreviousData,
    enabled,
  });
  const items: T[] = list.data?.pages.flatMap((page) => page[key]) ?? [];
  return { items, list };
}
