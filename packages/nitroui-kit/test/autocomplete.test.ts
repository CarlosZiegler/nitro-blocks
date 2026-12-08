import { expect, test } from "bun:test";
import {
  canChoose,
  createSuggestionLoader,
  firstChoice,
  foldText,
  groupSuggestions,
  highlightSegments,
  matchItems,
  matchRank,
  toggleKey,
  withListReason,
  type AutocompleteItem,
  type AutocompleteResults,
  type SuggestionSource,
} from "../src/components/autocomplete/primitive";
import { actionDetails } from "../src/core";

const cities: AutocompleteItem[] = [
  { key: "ber", label: "Berlin", section: "Germany" },
  { key: "zrh", label: "Zürich", section: "Switzerland" },
  { key: "sao", label: "São Paulo", section: "Brazil" },
  { key: "nyc", label: "New York", section: "United States" },
  { key: "york", label: "York", section: "United Kingdom" },
  { key: "bern", label: "Bern", section: "Switzerland", disabled: true },
];

function fakeTimers() {
  let now = 0;
  const queue: { at: number; run: () => void; id: number }[] = [];
  let next = 0;
  return {
    set(run: () => void, ms: number) {
      const id = ++next;
      queue.push({ at: now + ms, run, id });
      return id;
    },
    clear(handle: unknown) {
      const index = queue.findIndex((entry) => entry.id === handle);
      if (index >= 0) queue.splice(index, 1);
    },
    advance(ms: number) {
      now += ms;
      for (const entry of [...queue].sort((a, b) => a.at - b.at)) {
        if (entry.at > now) continue;
        queue.splice(queue.indexOf(entry), 1);
        entry.run();
      }
    },
    pending: () => queue.length,
  };
}

test("folds case and diacritics so plain typing finds accented names", () => {
  expect(foldText("São Paulo")).toBe("sao paulo");
  expect(foldText("ZÜRICH")).toBe("zurich");
  expect(matchItems(cities, "zur").map((item) => item.key)).toEqual(["zrh"]);
  expect(matchItems(cities, "SAO").map((item) => item.key)).toEqual(["sao"]);
});

test("ranks a match at the start, then at a word start, then inside a word, keeping order among equals", () => {
  expect(matchRank("York", "york")).toBe(0);
  expect(matchRank("New York", "york")).toBe(1);
  expect(matchRank("Berlin", "rli")).toBe(2);
  expect(matchRank("Berlin", "xyz")).toBe(-1);
  expect(matchItems(cities, "york").map((item) => item.key)).toEqual(["york", "nyc"]);
  expect(matchItems(cities, "ber").map((item) => item.key)).toEqual(["ber", "bern"]);
  expect(matchItems(cities, "or", "startsWith").map((item) => item.key)).toEqual([]);
  expect(matchItems(cities, "yo", "startsWith").map((item) => item.key)).toEqual(["york", "nyc"]);
  expect(matchItems(cities, "anything", "none")).toHaveLength(cities.length);
  expect(matchItems(cities, "  ")).toHaveLength(cities.length);
});

test("matches `textValue` when an item's label is not what people type", () => {
  const items = [{ key: "us", label: "🇺🇸 United States", textValue: "United States USA" }];
  expect(matchItems(items, "usa").map((item) => item.key)).toEqual(["us"]);
});

test("highlights every match in the original text, across folded diacritics", () => {
  expect(highlightSegments("Zürich", "zu")).toEqual([
    { text: "Zü", match: true },
    { text: "rich", match: false },
  ]);
  expect(highlightSegments("Banana", "an")).toEqual([
    { text: "B", match: false },
    { text: "an", match: true },
    { text: "an", match: true },
    { text: "a", match: false },
  ]);
  expect(highlightSegments("Berlin", "")).toEqual([{ text: "Berlin", match: false }]);
  expect(highlightSegments("Berlin", "xyz")).toEqual([{ text: "Berlin", match: false }]);
  const joined = highlightSegments("São Paulo", "o p").map((segment) => segment.text).join("");
  expect(joined).toBe("São Paulo");
});

test("groups suggestions into sections in order of first appearance", () => {
  const sections = groupSuggestions([cities[1]!, cities[0]!, cities[5]!, { key: "x", label: "X" }]);
  expect(sections.map((section) => section.title)).toEqual(["Switzerland", "Germany", undefined]);
  expect(sections[0]!.items.map((item) => item.key)).toEqual(["zrh", "bern"]);
});

test("filters static items at once and stays idle below the minimum query length", () => {
  const published: AutocompleteResults[] = [];
  const loader = createSuggestionLoader(() => ({ items: cities, minQueryLength: 2 }), (results) => published.push(results));
  loader.request("b");
  expect(published.at(-1)).toEqual({ status: "idle", query: "b", items: [] });
  loader.request("be");
  expect(published.at(-1)?.status).toBe("ready");
  expect(published.at(-1)?.items.map((item) => item.key)).toEqual(["ber", "bern"]);
  loader.request("qq");
  expect(published.at(-1)).toEqual({ status: "empty", query: "qq", items: [] });
});

test("debounces a loader, keeps the previous suggestions while loading and aborts superseded requests", async () => {
  const timers = fakeTimers();
  const signals: { query: string; signal: { aborted: boolean } }[] = [];
  const resolvers = new Map<string, (items: AutocompleteItem[]) => void>();
  const source: SuggestionSource = {
    debounce: 200,
    loadItems: (query, { signal }) => {
      signals.push({ query, signal });
      return new Promise<AutocompleteItem[]>((resolve) => resolvers.set(query, resolve));
    },
  };
  const published: AutocompleteResults[] = [];
  const loader = createSuggestionLoader(() => source, (results) => published.push(results), timers);

  loader.request("b");
  loader.request("be");
  expect(published.map((results) => results.status)).toEqual(["loading", "loading"]);
  timers.advance(199);
  expect(signals).toHaveLength(0);
  timers.advance(1);
  // Typing paused once: only the last query ran.
  expect(signals.map((entry) => entry.query)).toEqual(["be"]);

  resolvers.get("be")!([cities[0]!]);
  await Promise.resolve();
  expect(published.at(-1)).toEqual({ status: "ready", query: "be", items: [cities[0]!] });

  loader.request("ber");
  // The previous list stays while the next query loads.
  expect(published.at(-1)).toEqual({ status: "loading", query: "ber", items: [cities[0]!] });
  timers.advance(200);
  loader.request("berl");
  expect(signals.find((entry) => entry.query === "ber")?.signal.aborted).toBe(true);
  // A late answer for the superseded query is ignored.
  resolvers.get("ber")!([cities[5]!]);
  await Promise.resolve();
  expect(published.at(-1)?.query).toBe("berl");
  timers.advance(200);
  resolvers.get("berl")!([]);
  await Promise.resolve();
  expect(published.at(-1)).toEqual({ status: "empty", query: "berl", items: [] });
});

test("reports a failed load as an error and retries the same query", async () => {
  let fail = true;
  const published: AutocompleteResults[] = [];
  const loader = createSuggestionLoader(() => ({
    debounce: 0,
    loadItems: async (query) => {
      if (fail) throw new Error("offline");
      return cities.filter((city) => city.label.startsWith(query));
    },
  }), (results) => published.push(results));
  expect(loader.retry()).toBe("unavailable");
  loader.request("Ber");
  await Promise.resolve();
  await Promise.resolve();
  expect(published.at(-1)?.status).toBe("error");
  fail = false;
  expect(loader.retry()).toBe("accepted");
  await Promise.resolve();
  await Promise.resolve();
  expect(published.at(-1)).toMatchObject({ status: "ready", query: "Ber" });
});

test("a loader that answers synchronously or throws is handled without a promise", () => {
  const published: AutocompleteResults[] = [];
  let throws = false;
  const loader = createSuggestionLoader(() => ({
    debounce: 0,
    loadItems: (query) => {
      if (throws) throw new Error("bad");
      return [{ key: query, label: query }];
    },
  }), (results) => published.push(results));
  loader.request("abc");
  expect(published.at(-1)).toEqual({ status: "ready", query: "abc", items: [{ key: "abc", label: "abc" }] });
  throws = true;
  loader.request("abcd");
  expect(published.at(-1)?.status).toBe("error");
});

test("cancel drops a pending debounce and the answer of a running request", async () => {
  const timers = fakeTimers();
  let resolve: ((items: AutocompleteItem[]) => void) | undefined;
  const published: AutocompleteResults[] = [];
  const loader = createSuggestionLoader(() => ({
    debounce: 100,
    loadItems: () => new Promise<AutocompleteItem[]>((done) => { resolve = done; }),
  }), (results) => published.push(results), timers);
  loader.request("a");
  loader.cancel();
  expect(timers.pending()).toBe(0);
  loader.request("ab");
  timers.advance(100);
  loader.cancel();
  resolve?.([cities[0]!]);
  await Promise.resolve();
  expect(published.map((results) => results.status)).toEqual(["loading", "loading"]);
});

test("chooses only listed, enabled suggestions and picks the first for the return key", () => {
  const results: AutocompleteResults = { status: "ready", query: "ber", items: [cities[5]!, cities[0]!] };
  expect(canChoose(results, "ber", false)).toBe("accepted");
  expect(canChoose(results, "bern", false)).toBe("disabled");
  expect(canChoose(results, "zrh", false)).toBe("unavailable");
  expect(canChoose(results, "ber", true)).toBe("disabled");
  expect(firstChoice(results)?.key).toBe("ber");
  expect(firstChoice({ status: "empty", query: "x", items: [] })).toBeUndefined();
  expect(firstChoice({ status: "error", query: "x", items: [cities[0]!] })).toBeUndefined();
});

test("toggles keys for multiple selection and attaches the reason to change details", () => {
  expect(toggleKey(["a"], "b")).toEqual(["a", "b"]);
  expect(toggleKey(["a", "b"], "a")).toEqual(["b"]);
  const details = withListReason(actionDetails("user"), "select");
  expect(details.reason).toBe("select");
  expect(details.source).toBe("user");
  expect(withListReason(actionDetails("api"), undefined).reason).toBeUndefined();
});
