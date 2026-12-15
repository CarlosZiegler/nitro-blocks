import { afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { createRegistry } from "../src/agent/registry";
import { autocompletePrimitive, type AutocompleteItem } from "../src/components/autocomplete/primitive";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps, nativeHosts, nativeValue, takeNativeCalls } = await compileForRenderTest<{
  AgentProvider: typeof import("../src/agent").AgentProvider;
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  Autocomplete: typeof import("../src/components/autocomplete").Autocomplete;
}>(`
  export { AgentProvider } from "../src/agent";
  export { ThemeProvider } from "../src/theme";
  export { Autocomplete } from "../src/components/autocomplete";
`);
const { AgentProvider, ThemeProvider, Autocomplete } = components;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function eventually(check: () => boolean, timeout = 1_000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error("Timed out waiting for the condition.");
    await sleep(5);
  }
}

const cities: AutocompleteItem[] = [
  { key: "ber", label: "Berlin", section: "Germany" },
  { key: "bre", label: "Bremen", section: "Germany" },
  { key: "zrh", label: "Zürich", section: "Switzerland" },
  { key: "bern", label: "Bern", section: "Switzerland", disabled: true },
];

const labels = {
  label: "City",
  clearLabel: "Clear city",
  loadingLabel: "Loading cities",
  emptyLabel: "No city found",
  errorLabel: "Cities could not load",
  retryLabel: "Try again",
  resultsLabel: (count: number) => `${count} cities`,
  selectedLabel: (label: string) => `${label} selected`,
};

afterEach(() => {
  render(null);
  takeNativeCalls();
});

function mount(props: Record<string, unknown> = {}) {
  const registry = createRegistry();
  registry.setForeground("home");
  const api = autocompletePrimitive.createApi();
  const changes: string[] = [];
  render(createElement(
    AgentProvider, { registry, route: "home" },
    createElement(ThemeProvider, { scheme: "light" },
      createElement(Autocomplete.Root, {
        ...labels,
        items: cities,
        agentId: "city",
        api,
        onValueChange: (value: unknown, details: { source: string }) => changes.push(`value:${JSON.stringify(value)}:${details.source}`),
        onOpenChange: (open: boolean, details: { reason?: string }) => changes.push(`open:${open}:${details.reason ?? "-"}`),
        ...props,
      } as never),
    ),
  ));
  return { registry, api, changes };
}

const editor = () => nativeProps("KitTextEditor")!;
const panel = () => nativeProps("KitFloatingPanel")!;
const type = (text: string) => flush(() => (editor().onEdit as (value: string) => void)(text));
const row = (label: string) => nativeProps("KitSemantics", label);

test("typing filters, opens the list with sections and choosing fills the field and closes", () => {
  const { changes } = mount();
  expect(panel().open).toBe(false);
  type("b");
  expect(panel().open).toBe(true);
  expect(row("Berlin")).toBeDefined();
  expect(row("Bremen")).toBeDefined();
  expect(row("Zürich")).toBeUndefined();
  expect(row("Bern")?.disabled).toBe(true);
  expect(nativeHosts("KitSemantics").some((host) => host.label === "Germany" && host.heading)).toBe(true);
  flush(() => (row("Bremen")!.onActivate as () => void)());
  expect(nativeValue("KitTextEditor")).toBe("Bremen");
  expect(panel().open).toBe(false);
  expect(takeNativeCalls()).toEqual(["selection"]);
  expect(changes).toEqual(["open:true:input", 'value:"bre":user', "open:false:select"]);
});

test("the return key chooses the first enabled suggestion, and a strict field restores its label on blur", () => {
  const { changes } = mount({ defaultValue: "zrh", selectedItems: [cities[2]] });
  type("ber");
  flush(() => (editor().onSubmit as () => void)());
  expect(nativeValue("KitTextEditor")).toBe("Berlin");
  expect(changes).toContain('value:"ber":user');
  flush(() => (editor().onFocusChange as (focused: boolean) => void)(true));
  type("nothing");
  expect(row("No city found")).toBeDefined();
  flush(() => (editor().onFocusChange as (focused: boolean) => void)(false));
  expect(nativeValue("KitTextEditor")).toBe("Berlin");
  expect(panel().open).toBe(false);
});

test("free text commits through onCustomValue and clears the selection", () => {
  const custom: string[] = [];
  mount({ allowsCustomValue: true, defaultValue: "ber", onCustomValue: (text: string) => custom.push(text) });
  type("Basel");
  flush(() => (editor().onSubmit as () => void)());
  expect(custom).toEqual(["Basel"]);
  expect(nativeValue("KitTextEditor")).toBe("Basel");
});

test("multiple selection adds chips, keeps typing in the field and removes a chip", () => {
  let keys: readonly string[] = [];
  mount({ multiple: true, removeLabel: (label: string) => `Remove ${label}`, onValueChange: (next: readonly string[]) => { keys = next; } });
  type("b");
  flush(() => (row("Berlin")!.onActivate as () => void)());
  expect(keys).toEqual(["ber"]);
  expect(nativeValue("KitTextEditor")).toBe("");
  type("zu");
  flush(() => (row("Zürich")!.onActivate as () => void)());
  expect(keys).toEqual(["ber", "zrh"]);
  const remove = nativeHosts("KitSemantics").find((host) => host.label === "Remove Berlin");
  expect(remove).toBeDefined();
  flush(() => (remove!.onActivateWithOrigin as (fromTouch: boolean) => void)(true));
  expect(keys).toEqual(["zrh"]);
});

test("a loader shows loading, then its results; an error offers a retry", async () => {
  let fail = true;
  mount({
    items: undefined,
    debounce: 10,
    loadItems: async (query: string) => {
      await sleep(5);
      if (fail) throw new Error("offline");
      return cities.filter((city) => city.label.toLowerCase().startsWith(query.toLowerCase()));
    },
  });
  type("ber");
  expect(row("Loading cities")).toBeDefined();
  await eventually(() => row("Cities could not load") !== undefined);
  fail = false;
  flush(() => (row("Try again")!.onActivate as () => void)());
  await eventually(() => row("Berlin") !== undefined);
  expect(row("Loading cities")).toBeUndefined();
});

test("minQueryLength 0 lists every suggestion on focus; a press outside closes the list", () => {
  const { changes } = mount({ minQueryLength: 0 });
  flush(() => (editor().onFocusChange as (focused: boolean) => void)(true));
  expect(panel().open).toBe(true);
  expect(row("Zürich")).toBeDefined();
  flush(() => (panel().onDismiss as (reason: string) => void)("outside"));
  expect(panel().open).toBe(false);
  expect(changes).toEqual(["open:true:focus", "open:false:overlay"]);
});

test("the clear button empties the query and the strict selection", () => {
  const { changes } = mount({ defaultValue: "ber", defaultInputValue: "Berlin" });
  const clear = row("Clear city");
  expect(clear).toBeDefined();
  flush(() => (clear!.onActivate as () => void)());
  expect(nativeValue("KitTextEditor")).toBe("");
  expect(changes).toContain("value:null:user");
  expect(takeNativeCalls()).toEqual(["impact:light"]);
});

test("the agent types a query, sees the options and chooses one", async () => {
  const { registry } = mount();
  const [combo] = registry.query({ role: "combobox" });
  expect(combo?.name).toBe("City");
  expect(await registry.act({ steps: [{ ref: combo!.ref, action: "setValue", args: "b" }] })).toEqual([{ status: "accepted" }]);
  const [listed] = registry.query({ role: "combobox" });
  expect(listed?.options?.map((option) => option.key)).toEqual(["ber", "bre"]);
  expect(await registry.act({ steps: [{ ref: listed!.ref, action: "select", args: "bre" }] })).toEqual([{ status: "accepted" }]);
  expect(nativeValue("KitTextEditor")).toBe("Bremen");
  expect(takeNativeCalls()).toEqual([]);
});

test("the list follows the field's geometry and stays clear of the keyboard", () => {
  mount();
  type("b");
  expect(panel().ready).toBe(false);
  flush(() => (panel().onGeometry as (geometry: object) => void)({ side: "top", available: 140, anchorWidth: 320, anchorHeight: 44 }));
  expect(panel().ready).toBe(true);
  expect(panel().layout).toMatchObject({ width: 320, maxHeight: 140 });
  expect(panel().avoidKeyboard).toBeUndefined();
  expect(panel().placement).toBe("bottom");
});
