export type FilterOptionsResult<T> =
  | { kind: "loaded"; options: T }
  | { kind: "failed"; error: unknown };

export async function getCachedFilterOptions<T>(
  cache: Map<string, T>,
  sourceId: string,
  fetchOptions: () => Promise<T>,
): Promise<FilterOptionsResult<T>> {
  if (cache.has(sourceId)) return { kind: "loaded", options: cache.get(sourceId)! };

  try {
    const options = await fetchOptions();
    cache.set(sourceId, options);
    return { kind: "loaded", options };
  } catch (error) {
    return { kind: "failed", error };
  }
}

export function getTagSearchRoute<T>(
  filterOptions: FilterOptionsResult<T>,
  hasMatchingFilter: boolean,
): "skip" | "source-filter" | "keyword" {
  if (filterOptions.kind === "failed") return "skip";
  return hasMatchingFilter ? "source-filter" : "keyword";
}
