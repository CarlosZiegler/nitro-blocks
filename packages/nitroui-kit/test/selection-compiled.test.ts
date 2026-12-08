import { afterEach, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { createRegistry } from "../src/agent/registry";
import { checkboxPrimitive } from "../src/components/checkbox/primitive";
import { pressControlField } from "../src/components/control-field/primitive";
import { radioGroupPrimitive } from "../src/components/radio-group/primitive";
import { segmentedControlPrimitive } from "../src/components/segmented-control/primitive";
import { selectPrimitive } from "../src/components/select/primitive";
import { switchPrimitive } from "../src/components/switch/primitive";
import { tagGroupPrimitive } from "../src/components/tag-group/primitive";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps, nativeValue, nativeHosts, takeNativeCalls } = await compileForRenderTest<{
  AgentProvider: typeof import("../src/agent").AgentProvider;
  Switch: typeof import("../src/components/switch").Switch;
  Checkbox: typeof import("../src/components/checkbox").Checkbox;
  RadioGroup: typeof import("../src/components/radio-group").RadioGroup;
  SegmentedControl: typeof import("../src/components/segmented-control").SegmentedControl;
  TagGroup: typeof import("../src/components/tag-group").TagGroup;
  Select: typeof import("../src/components/select").Select;
}>(`
  export { AgentProvider } from "../src/agent";
  export { Switch } from "../src/components/switch/switch";
  export { Checkbox } from "../src/components/checkbox/checkbox";
  export { RadioGroup } from "../src/components/radio-group/radio-group";
  export { SegmentedControl } from "../src/components/segmented-control/segmented-control";
  export { TagGroup } from "../src/components/tag-group/tag-group";
  export { Select } from "../src/components/select/select";
`);

const { AgentProvider, Switch, Checkbox, RadioGroup, SegmentedControl, TagGroup, Select } = components;
const options = [{ value: "first", label: "First" }, { value: "second", label: "Second" }];
const agentId = "control";
const label = "Test control";

function mount(children: ReactNode) {
  const registry = createRegistry();
  registry.setForeground("settings");
  render(createElement(AgentProvider, { registry, route: "settings", children }));
  return registry;
}

afterEach(() => render(null));

test("a compiled Switch publishes a forwarded uncontrolled toggle", () => {
  const api = switchPrimitive.createApi();
  const registry = mount(createElement(Switch.Root, { label, agentId, api, variant: "tonal" }));
  const snapshot = () => registry.query({ role: "switch" })[0];
  const thumbColor = () => nativeProps("KitSwitch")?.thumbColor;

  expect(snapshot()?.value).toBe(false);
  expect(thumbColor()).toBeUndefined();
  flush(() => expect(pressControlField({ controlApi: api }, "api")).toBe("accepted"));
  expect(snapshot()?.value).toBe(true);
  expect(snapshot()?.state?.checked).toBe(true);
  expect(thumbColor()).toBeDefined();
  expect(nativeValue("KitSwitch")).toBe(true);
});

test("a compiled Checkbox publishes an uncontrolled toggle", () => {
  const api = checkboxPrimitive.createApi();
  const registry = mount(createElement(Checkbox.Root, {
    label, agentId, api,
    styles: { indicator: ({ state }) => ({ text: { fontSize: state.checked ? 30 : 24 } }) },
  }));
  const snapshot = () => registry.query({ role: "checkbox" })[0];
  const symbolSize = () => nativeProps("KitCheckbox")?.symbolSize;

  expect(snapshot()?.value).toBe(false);
  expect(symbolSize()).toBe(24);
  flush(() => expect(api.current?.toggle()).toBe("accepted"));
  expect(snapshot()?.value).toBe(true);
  expect(symbolSize()).toBe(30);
  expect(nativeValue("KitCheckbox")).toBe("true");
});

type HostProps = {
  onActivate?: () => void;
  accessibilityHidden?: boolean;
  disabled?: boolean;
  layout?: { minHeight?: number; flex?: number };
};
const tappable = () =>
  (nativeHosts("KitSemantics") as HostProps[]).filter((host) => host.onActivate && host.accessibilityHidden);
/** The default text column, then the label and hint inside it. */
function tappableText() {
  const hosts = tappable();
  const column = hosts.find((host) => host.layout?.flex === 1);
  return [column, ...hosts.filter((host) => host !== column)];
}

test("a tap on a Switch's label or text column toggles it once without a second focus stop", () => {
  const registry = mount(createElement(Switch.Root, { label, agentId }));
  const snapshot = () => registry.query({ role: "switch" })[0];
  takeNativeCalls();
  // The text column and the label: both hidden from assistive technology, both toggle.
  const [column, labelHost] = tappableText();
  expect(tappableText()).toHaveLength(2);
  expect(column?.layout?.minHeight).toBe(44);
  expect(labelHost?.layout?.minHeight).toBe(44);

  flush(() => labelHost?.onActivate?.());
  expect(snapshot()?.value).toBe(true);
  expect(nativeValue("KitSwitch")).toBe(true);
  expect(takeNativeCalls()).toEqual(["selection"]);
  flush(() => column?.onActivate?.());
  expect(snapshot()?.value).toBe(false);
  expect(takeNativeCalls()).toEqual(["selection"]);
  expect(registry.query({ role: "switch" })).toHaveLength(1);
});

test("a disabled or refused Switch ignores a tap on its label", () => {
  const changes: boolean[] = [];
  mount(createElement(Switch.Root, {
    label, agentId, hint: "More", value: false,
    onValueChange: (value: boolean, details: { preventDefault(): void }) => {
      changes.push(value);
      details.preventDefault();
    },
  }));
  takeNativeCalls();
  const [column, ...text] = tappableText();
  // With a hint, the label and hint keep their text height; the column still reserves the target.
  expect(text).toHaveLength(2);
  expect(text.map((host) => host?.layout?.minHeight)).toEqual([undefined, undefined]);
  expect(column?.layout?.minHeight).toBe(44);
  const labelHost = text[0];
  flush(() => labelHost?.onActivate?.());
  expect(changes).toEqual([true]);
  expect(nativeValue("KitSwitch")).toBe(false);
  expect(takeNativeCalls()).toEqual([]);

  render(null);
  mount(createElement(Switch.Root, { label, agentId, disabled: true }));
  expect(tappableText().every((host) => host?.disabled)).toBe(true);
});

test("a tap on a Checkbox's label toggles it once with one haptic", () => {
  const registry = mount(createElement(Checkbox.Root, { label, agentId }));
  const snapshot = () => registry.query({ role: "checkbox" })[0];
  takeNativeCalls();
  const [column, labelHost] = tappableText();
  expect(column?.layout?.minHeight).toBe(44);
  expect(labelHost?.layout?.minHeight).toBe(44);
  flush(() => labelHost?.onActivate?.());
  expect(snapshot()?.value).toBe(true);
  expect(takeNativeCalls()).toEqual(["selection"]);
  flush(() => column?.onActivate?.());
  expect(snapshot()?.value).toBe(false);
});

test("a compiled RadioGroup publishes an uncontrolled selection", () => {
  const api = radioGroupPrimitive.createApi();
  const registry = mount(createElement(RadioGroup.Root, {
    label, agentId, api, options,
    styles: { item: ({ state }) => ({ layout: { minHeight: state.value === "second" ? 56 : 48 } }) },
  }));
  const snapshot = () => registry.query({ role: "radiogroup" })[0];
  const targetSize = () => (nativeProps("KitRadioGroup")?.options as { targetSize: number }[])[1]?.targetSize;

  expect(snapshot()?.value).toBe("first");
  expect(targetSize()).toBe(48);
  flush(() => expect(api.current?.select("second")).toBe("accepted"));
  expect(snapshot()?.value).toBe("second");
  expect(targetSize()).toBe(56);
  expect(nativeValue("KitRadioGroup")).toBe("second");
});

test("a compiled SegmentedControl publishes an uncontrolled selection", () => {
  const api = segmentedControlPrimitive.createApi();
  const registry = mount(createElement(SegmentedControl.Root, {
    label, agentId, api, options,
    styles: { label: ({ state }) => ({ text: { fontSize: state.value === "second" ? 18 : 15 } }) },
  }));
  const snapshot = () => registry.query({ role: "radiogroup" })[0];
  const fontSize = () => nativeProps("KitSegmentedControl")?.fontSize;

  expect(snapshot()?.value).toBe("first");
  expect(fontSize()).toBe(15);
  flush(() => expect(api.current?.select("second")).toBe("accepted"));
  expect(snapshot()?.value).toBe("second");
  expect(fontSize()).toBe(18);
  expect(nativeValue("KitSegmentedControl")).toBe("second");
});

test("a compiled TagGroup publishes an uncontrolled selection", () => {
  const api = tagGroupPrimitive.createApi();
  const group = (items: typeof options) => createElement(TagGroup.Root, {
    label, agentId, api, items, selectionMode: "single",
  });
  const registry = mount(group(options));
  const snapshot = () => registry.query({ role: "group", name: label })[0];
  const selected = () => nativeProps("KitSemantics", "Second")?.selected;

  expect(snapshot()?.value).toBe("");
  expect(selected()).toBe(false);
  flush(() => expect(api.current?.select("second")).toBe("accepted"));
  expect(snapshot()?.value).toBe("second");
  expect(selected()).toBe(true);

  // The key stays in the uncontrolled selection when the item list filters it out.
  const showItems = (items: typeof options) =>
    render(createElement(AgentProvider, { registry, route: "settings", children: group(items) }));
  showItems(options.slice(0, 1));
  expect(snapshot()?.value).toBe("");
  showItems(options);
  expect(snapshot()?.value).toBe("second");
  expect(selected()).toBe(true);
});

test("a compiled Select publishes an uncontrolled selection", async () => {
  const api = selectPrimitive.createApi();
  const registry = mount(createElement(Select.Root, {
    label, agentId, api, placeholder: "Pick one", doneLabel: "Done", cancelLabel: "Cancel",
    items: options.map(({ value, label }) => ({ key: value, label })),
  }));
  const snapshot = () => registry.query({ role: "combobox" })[0];
  const selection = () => nativeProps("KitSelect")?.selection;

  expect(snapshot()?.value).toBeNull();
  expect(nativeProps("KitSelect")?.displayValue).toBe("Pick one");
  expect(selection()).toBeUndefined();
  flush(() => expect(api.current?.open()).toBe("accepted"));
  const result = flush(() => api.current?.select("second"));
  // The new selection and dismissal commit together.
  expect(registry.query({ role: "listbox" })).toHaveLength(0);
  expect(snapshot()?.value).toBe("second");
  expect(selection()).toBe("second");
  expect(await result).toBe("accepted");
});
