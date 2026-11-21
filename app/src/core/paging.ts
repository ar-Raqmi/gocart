/** Every list page shows at most this many rows; the rest is reached through the pager. */
export const PAGE_SIZE = 10;

export interface Paged<T> { rows: T[]; page: number; pages: number; total: number }

/** `?page=` as a whole number >= 1 (anything else is page 1). */
export function pageNumber(raw: unknown): number {
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** Page number clamped to the pages that exist, and the row offset it starts at. */
export function pageWindow(total: number, page: number): { page: number; pages: number; offset: number } {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  return { page: current, pages, offset: (current - 1) * PAGE_SIZE };
}

/** One page of rows already in memory (for lists filtered in code). */
export function slicePage<T>(all: T[], page: number): Paged<T> {
  const { page: current, pages, offset } = pageWindow(all.length, page);
  return { rows: all.slice(offset, offset + PAGE_SIZE), page: current, pages, total: all.length };
}

/** href builder for the pager: the current path and query with only `key` changed. */
export function pageLinks(path: string, params: Record<string, string | number | undefined>, key = "page"): (page: number) => string {
  return (page) => {
    const query = new URLSearchParams(Object.entries({ ...params, [key]: page > 1 ? page : undefined }).filter((entry): entry is [string, string | number] => Boolean(entry[1])).map(([name, value]) => [name, String(value)]));
    return query.size ? `${path}?${query}` : path;
  };
}
