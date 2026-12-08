import { definePrimitive, type ActionDetails, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";

export type AutocompleteItem = {
  key: string;
  label: string;
  /** A second line, e.g. the region of a city. */
  description?: string;
  /** Items with the same section are grouped under its heading, in order of first appearance. */
  section?: string;
  /** An SF Symbol name (with the kit's Android glyph fallback). Decorative. */
  icon?: string;
  disabled?: boolean;
  /** The text the query is matched against. Defaults to `label`. */
  textValue?: string;
};

/** A cancellation signal: the platform `AbortSignal` where the runtime has one. */
export interface AutocompleteSignal {
  readonly aborted: boolean;
}

/**
 * Loads suggestions for a query. Return the items, or a promise of them; the kit ignores the
 * result of a query the person has already typed past, and aborts `signal` for it.
 */
export type AutocompleteLoader = (
  query: string,
  options: { signal: AutocompleteSignal },
) => readonly AutocompleteItem[] | PromiseLike<readonly AutocompleteItem[]>;

/** How `items` are matched against the query. `none` shows every item, e.g. when the app filters. */
export type AutocompleteFilter = "contains" | "startsWith" | "none";

/**
 * `idle` (no query long enough), `loading`, `ready` (suggestions), `empty` (no match) or `error`
 * (the loader failed).
 */
export type AutocompleteStatus = "idle" | "loading" | "ready" | "empty" | "error";

export type AutocompleteResults = {
  status: AutocompleteStatus;
  query: string;
  items: readonly AutocompleteItem[];
};

/**
 * Why the list opened or closed: `input` (typing), `focus`, `select` (a suggestion was chosen),
 * `submit` (the return key), `blur`, `clear`, `overlay` (a press outside the list and the field) or
 * `escape`. Controller and agent calls leave it out.
 */
export type AutocompleteChangeReason = "input" | "focus" | "select" | "submit" | "blur" | "clear" | "overlay" | "escape";

export interface AutocompleteChangeDetails extends ActionDetails {
  readonly reason?: AutocompleteChangeReason;
}

export type AutocompleteState = {
  open: boolean;
  disabled: boolean;
  invalid: boolean;
  focused: boolean;
  empty: boolean;
  status: AutocompleteStatus;
  multiple: boolean;
};

export type AutocompleteActions = {
  open(source?: ActionSource): ChangeStatus;
  close(source?: ActionSource): ChangeStatus;
  /** Type a query, as if the person had typed it. */
  setInputValue(text: string, source?: ActionSource): ChangeStatus;
  /** Choose a suggestion that is currently listed. */
  select(key: string, source?: ActionSource): ChangeStatus;
  /** Remove a chosen key (multiple selection), or clear the selection (single). */
  remove(key: string, source?: ActionSource): ChangeStatus;
  clear(source?: ActionSource): ChangeStatus;
  focus(source?: ActionSource): ActionStatus;
  blur(source?: ActionSource): ActionStatus;
  /** Load the current query again after an error. */
  retry(source?: ActionSource): ActionStatus;
};

export const autocompletePrimitive = definePrimitive<AutocompleteState, AutocompleteActions>()({
  parts: [
    "root", "label", "field", "tags", "tag", "input", "clear", "hint", "error",
    "list", "section", "sectionTitle", "item", "itemLabel", "itemMatch", "itemDescription", "status", "retry",
  ],
});

// MARK: - Matching

/** Lower case without diacritics, so "zur" finds "Zürich" and "SAO" finds "São Paulo". */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** The folded text with, for each folded character, the index of the original it came from. */
function foldWithMap(text: string) {
  let folded = "";
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    const part = foldText(char);
    for (let i = 0; i < part.length; i += 1) origin.push(index);
    folded += part;
    index += char.length;
  }
  origin.push(index);
  return { folded, origin };
}

/** Rank: 0 starts the text, 1 starts a word, 2 inside a word, -1 no match. */
export function matchRank(text: string, query: string): number {
  const needle = foldText(query.trim());
  if (!needle) return 0;
  const haystack = foldText(text);
  const at = haystack.indexOf(needle);
  if (at < 0) return -1;
  if (at === 0) return 0;
  return /[\s\-_/(.,]/.test(haystack[at - 1] ?? "") ? 1 : haystack.indexOf(` ${needle}`) >= 0 ? 1 : 2;
}

/** Filter and rank `items` for a query, keeping the given order among equals. */
export function matchItems(
  items: readonly AutocompleteItem[],
  query: string,
  filter: AutocompleteFilter = "contains",
): AutocompleteItem[] {
  if (filter === "none" || !query.trim()) return [...items];
  const ranked: { item: AutocompleteItem; rank: number; order: number }[] = [];
  items.forEach((item, order) => {
    const rank = matchRank(item.textValue ?? item.label, query);
    if (rank < 0 || (filter === "startsWith" && rank > 1)) return;
    ranked.push({ item, rank, order });
  });
  ranked.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return ranked.map((entry) => entry.item);
}

export type HighlightSegment = { text: string; match: boolean };

/** Split a label into matched and unmatched runs for the query, ignoring case and diacritics. */
export function highlightSegments(label: string, query: string): HighlightSegment[] {
  const needle = foldText(query.trim());
  if (!needle) return [{ text: label, match: false }];
  const { folded, origin } = foldWithMap(label);
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  let from = 0;
  while (from <= folded.length - needle.length) {
    const at = folded.indexOf(needle, from);
    if (at < 0) break;
    const start = origin[at] ?? 0;
    const end = origin[at + needle.length] ?? label.length;
    if (start > cursor) segments.push({ text: label.slice(cursor, start), match: false });
    if (end > start) segments.push({ text: label.slice(start, end), match: true });
    cursor = end;
    from = at + needle.length;
  }
  if (cursor < label.length) segments.push({ text: label.slice(cursor), match: false });
  return segments.length ? segments : [{ text: label, match: false }];
}

export type AutocompleteSection = { title?: string; items: AutocompleteItem[] };

/** Group items by `section`, keeping the order in which sections and items first appear. */
export function groupSuggestions(items: readonly AutocompleteItem[]): AutocompleteSection[] {
  const sections: AutocompleteSection[] = [];
  const index = new Map<string | undefined, AutocompleteSection>();
  for (const item of items) {
    let section = index.get(item.section);
    if (!section) {
      section = { title: item.section, items: [] };
      index.set(item.section, section);
      sections.push(section);
    }
    section.items.push(item);
  }
  return sections;
}

// MARK: - Loading

type Timers = {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
};

const systemTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

type Abortable = { signal: AutocompleteSignal; abort(): void };

/** The runtime's AbortController where there is one, so `fetch` can take the signal. */
function createAbortable(): Abortable {
  const Native = (globalThis as { AbortController?: new () => Abortable }).AbortController;
  if (Native) return new Native();
  const signal = { aborted: false };
  return { signal, abort: () => { signal.aborted = true; } };
}

function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return typeof value === "object" && value !== null && typeof (value as PromiseLike<T>).then === "function";
}

export type SuggestionSource = {
  items?: readonly AutocompleteItem[];
  loadItems?: AutocompleteLoader;
  filter?: AutocompleteFilter;
  /** Milliseconds a loader waits for typing to pause. Items filter at once. */
  debounce?: number;
  minQueryLength?: number;
};

export const defaultLoaderDebounce = 250;

/**
 * Turns queries into results. Items filter synchronously; a loader runs after the debounce, only
 * the latest query's answer is kept, and the previous request's signal is aborted. While a new
 * query loads, the previous suggestions stay listed.
 */
export function createSuggestionLoader(
  read: () => SuggestionSource,
  publish: (results: AutocompleteResults) => void,
  timers: Timers = systemTimers,
) {
  let results: AutocompleteResults = { status: "idle", query: "", items: [] };
  let pending: unknown;
  let request: Abortable | undefined;
  let generation = 0;

  function emit(next: AutocompleteResults) {
    results = next;
    publish(next);
  }

  function stop() {
    if (pending !== undefined) timers.clear(pending);
    pending = undefined;
    request?.abort();
    request = undefined;
  }

  function settle(query: string, ticket: number, items: readonly AutocompleteItem[]) {
    if (ticket !== generation) return;
    request = undefined;
    const { filter, loadItems } = read();
    // A loader answers for its query; filter only static items.
    const matched = loadItems ? [...items] : matchItems(items, query, filter);
    emit({ status: matched.length ? "ready" : "empty", query, items: matched });
  }

  function run(query: string, ticket: number) {
    pending = undefined;
    const { loadItems } = read();
    if (!loadItems) return;
    const abortable = createAbortable();
    request = abortable;
    let answer: ReturnType<AutocompleteLoader>;
    try {
      answer = loadItems(query, { signal: abortable.signal });
    } catch {
      if (ticket === generation) emit({ status: "error", query, items: results.items });
      return;
    }
    if (!isThenable<readonly AutocompleteItem[]>(answer)) {
      settle(query, ticket, answer);
      return;
    }
    answer.then(
      (items) => settle(query, ticket, items),
      () => {
        if (ticket !== generation || abortable.signal.aborted) return;
        request = undefined;
        emit({ status: "error", query, items: results.items });
      },
    );
  }

  return {
    get results() {
      return results;
    },
    request(query: string) {
      generation += 1;
      const ticket = generation;
      stop();
      const source = read();
      if (query.trim().length < (source.minQueryLength ?? 1)) {
        emit({ status: "idle", query, items: [] });
        return;
      }
      if (!source.loadItems) {
        settle(query, ticket, source.items ?? []);
        return;
      }
      emit({ status: "loading", query, items: results.status === "idle" ? [] : results.items });
      const wait = source.debounce ?? defaultLoaderDebounce;
      if (wait <= 0) run(query, ticket);
      else pending = timers.set(() => run(query, ticket), wait);
    },
    retry() {
      if (results.status !== "error") return "unavailable" as const;
      this.request(results.query);
      return "accepted" as const;
    },
    cancel() {
      generation += 1;
      stop();
    },
  };
}

// MARK: - Selection

/** Whether a listed key can be chosen. */
export function canChoose(results: AutocompleteResults, key: string, disabled: boolean): ActionStatus {
  if (disabled) return "disabled";
  const item = results.items.find((candidate) => candidate.key === key);
  if (!item) return "unavailable";
  return item.disabled ? "disabled" : "accepted";
}

/** The first suggestion the return key would choose. */
export function firstChoice(results: AutocompleteResults): AutocompleteItem | undefined {
  return results.status === "ready" || results.status === "loading"
    ? results.items.find((item) => !item.disabled)
    : undefined;
}

/** Add a key, or remove it when it is already chosen. */
export function toggleKey(keys: readonly string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((existing) => existing !== key) : [...keys, key];
}

/** Attach the reason to the details an `onOpenChange` handler receives. */
export function withListReason<Details extends ActionDetails>(details: Details, reason: AutocompleteChangeReason | undefined) {
  if (reason !== undefined) Object.defineProperty(details, "reason", { value: reason, enumerable: true });
  return details as Details & { readonly reason?: AutocompleteChangeReason };
}
