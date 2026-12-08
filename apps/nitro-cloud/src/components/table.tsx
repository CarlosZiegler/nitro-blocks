import { Button } from "./reui/button.tsx";
import { Input } from "./reui/input.tsx";
import { SelectField } from "./ui.tsx";
import { useMemo, useState, type ReactNode } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
  SortIcon,
  ArrowDownIcon,
  ArrowUpIcon,
} from "./icons.tsx";
import {
  nextSort,
  pageWindow,
  paginate,
  searchRows,
  sortRows,
  type Page,
  type SortState,
  type SortValue,
} from "./table-model.ts";

const copy = {
  rowsPerPage: "Rows per page",
  range: (first: number, last: number, total: number) => `${first}–${last} of ${total}`,
  previous: "Previous page",
  next: "Next page",
  page: (page: number) => `Page ${page}`,
  pages: "Pages",
  sortBy: (label: string) => `Sort by ${label}`,
} as const;

const pageSizes = [10, 25, 50].map((size) => ({ value: String(size), label: String(size) }));

export interface TableView<T> extends Page<T> {
  query: string;
  setQuery: (query: string) => void;
  sort: SortState | null;
  toggleSort: (key: string) => void;
  setPage: (page: number) => void;
  pageSize: number;
  setPageSize: (size: number) => void;
}

/**
 * Client-side search, sort and pages over rows the loader already returned (at most a few hundred).
 * `sorts` maps a column key to the value it sorts by.
 */
export function useTableView<T>(
  rows: readonly T[],
  {
    text,
    sorts,
    initialSort = null,
    initialPageSize = 10,
  }: {
    text: (row: T) => string;
    sorts: Record<string, (row: T) => SortValue>;
    initialSort?: SortState | null;
    initialPageSize?: number;
  },
): TableView<T> {
  const [query, setQueryState] = useState("");
  const [sort, setSort] = useState<SortState | null>(initialSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const sortValue = sort ? sorts[sort.key] : undefined;
  const visible = useMemo(() => {
    const found = searchRows(rows, query, text);
    return sort && sortValue ? sortRows(found, sortValue, sort.direction) : found;
  }, [rows, query, text, sort, sortValue]);
  return {
    ...paginate(visible, page, pageSize),
    query,
    setQuery: (next) => {
      setQueryState(next);
      setPage(1);
    },
    sort,
    toggleSort: (key) => {
      setSort((current) => nextSort(current, key));
      setPage(1);
    },
    setPage,
    pageSize,
    setPageSize: (size) => {
      setPageSizeState(size);
      setPage(1);
    },
  };
}

/** The bar above a table: tabs on the first row, then search and selects. */
export function TableToolbar({ children }: { children: ReactNode }) {
  return <div className="table-toolbar">{children}</div>;
}

export function SearchField({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}) {
  return (
    <span className="search-field">
      <SearchIcon />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
}

/** A column header that sorts; aria-sort tells screen readers the current order. */
export function SortHeader<T>({
  view,
  column,
  num,
  children,
}: {
  view: TableView<T>;
  column: string;
  num?: boolean;
  children: string;
}) {
  const active = view.sort?.key === column ? view.sort.direction : null;
  return (
    <th
      className={num ? "num" : undefined}
      aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : "none"}
    >
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="sort-button"
        onClick={() => view.toggleSort(column)}
        title={copy.sortBy(children)}
      >
        {children}
        {active === "asc" ? <ArrowUpIcon /> : active === "desc" ? <ArrowDownIcon /> : <SortIcon />}
      </Button>
    </th>
  );
}

/** Rows per page, the visible range, and page buttons. */
export function Pagination<T>({ view, label }: { view: TableView<T>; label: string }) {
  if (view.total === 0) return null;
  return (
    <div className="pagination">
      <div className="page-size">
        <span aria-hidden="true">{copy.rowsPerPage}</span>
        <SelectField
          label={copy.rowsPerPage}
          size="sm"
          value={String(view.pageSize)}
          options={pageSizes}
          onChange={(size) => view.setPageSize(Number(size))}
        />
      </div>
      <span className="page-range tabular" aria-live="polite">
        {copy.range(view.first, view.last, view.total)}
      </span>
      <nav className="page-buttons" aria-label={`${label}: ${copy.pages}`}>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={copy.previous}
          disabled={view.page <= 1}
          onClick={() => view.setPage(view.page - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        {pageWindow(view.page, view.pageCount).map((page, index) =>
          page === null ? (
            <span key={`gap-${index}`} className="page-gap" aria-hidden="true">
              …
            </span>
          ) : (
            <Button
              key={page}
              variant="ghost"
              size="icon-sm"
              type="button"
              aria-label={copy.page(page)}
              aria-current={page === view.page ? "page" : undefined}
              onClick={() => view.setPage(page)}
            >
              {page}
            </Button>
          ),
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={copy.next}
          disabled={view.page >= view.pageCount}
          onClick={() => view.setPage(view.page + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </nav>
    </div>
  );
}
