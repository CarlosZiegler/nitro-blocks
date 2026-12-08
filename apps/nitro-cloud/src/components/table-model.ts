/** Pure table logic (search, sort, pages) behind `useTableView`; kept free of React so it is easy to test. */

export type SortDirection = "asc" | "desc";
export type SortValue = string | number | null | undefined;
export interface SortState {
  key: string;
  direction: SortDirection;
}

/** Rows whose text contains every word of the query, ignoring case. An empty query keeps all rows. */
export function searchRows<T>(rows: readonly T[], query: string, text: (row: T) => string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...rows];
  return rows.filter((row) => {
    const haystack = text(row).toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** A stable sort; empty values always go last, whatever the direction. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, direction: SortDirection): T[] {
  const sign = direction === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, key: value(row) }))
    .sort((a, b) => {
      const aEmpty = a.key === null || a.key === undefined || a.key === "";
      const bEmpty = b.key === null || b.key === undefined || b.key === "";
      if (aEmpty || bEmpty) return aEmpty === bEmpty ? a.index - b.index : aEmpty ? 1 : -1;
      const order =
        typeof a.key === "number" && typeof b.key === "number"
          ? a.key - b.key
          : String(a.key).localeCompare(String(b.key), "en", { numeric: true });
      return order === 0 ? a.index - b.index : order * sign;
    })
    .map((entry) => entry.row);
}

/** The next sort after a header click: a new column starts descending, the same column flips. */
export function nextSort(current: SortState | null, key: string): SortState {
  if (current?.key !== key) return { key, direction: "desc" };
  return { key, direction: current.direction === "desc" ? "asc" : "desc" };
}

export interface Page<T> {
  rows: T[];
  page: number;
  pageCount: number;
  first: number;
  last: number;
  total: number;
}

/** One page of rows; `page` is clamped into range, so a shrinking result never shows an empty page. */
export function paginate<T>(rows: readonly T[], page: number, pageSize: number): Page<T> {
  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * pageSize;
  const slice = rows.slice(start, start + pageSize);
  return { rows: slice, page: current, pageCount, first: total ? start + 1 : 0, last: start + slice.length, total };
}

/** Page buttons to show: first, last, and a window around the current page, with null for a gap. */
export function pageWindow(page: number, pageCount: number, around = 1): (number | null)[] {
  const pages: (number | null)[] = [];
  for (let index = 1; index <= pageCount; index += 1) {
    if (index === 1 || index === pageCount || Math.abs(index - page) <= around) pages.push(index);
    else if (pages.at(-1) !== null) pages.push(null);
  }
  return pages;
}
