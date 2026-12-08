import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme";
import { chipDefaults } from "../src/components/chip/chip-styles";
import {
  createTagGroupModel,
  createTagGroupStore,
  mergeTagChipStyles,
  normalizeTagKeys,
  resolveTagRemoveConfirmation,
  sameTagItems,
  tagGroupPrimitive,
  type TagGroupOptions,
} from "../src/components/tag-group/primitive";

const items = [
  { value: "ios", label: "iOS" },
  { value: "android", label: "Android" },
  { value: "web", label: "Web", disabled: true },
];

test("TagGroup resolves per-tag removeConfirm and merges tag slot paint into Chip root styles", () => {
  const confirmation = {
    message: "Tag entfernen?",
    approveLabel: "Entfernen",
    cancelLabel: "Abbrechen",
  };
  const perItem = (item: (typeof items)[number]) =>
    item.value === "ios" ? { ...confirmation, message: `${item.label} entfernen?` } : undefined;
  expect(resolveTagRemoveConfirmation(undefined, items[0])).toBeUndefined();
  expect(resolveTagRemoveConfirmation(confirmation, items[0])).toEqual(confirmation);
  expect(resolveTagRemoveConfirmation(perItem, items[0])).toEqual({
    ...confirmation,
    message: "iOS entfernen?",
  });
  expect(resolveTagRemoveConfirmation(perItem, items[1])).toBeUndefined();

  expect(sameTagItems(items, items.map((entry) => ({ ...entry })))).toBe(true);
  expect(sameTagItems(items, items.slice(0, 2))).toBe(false);

  const merged = mergeTagChipStyles({
    layout: { borderWidth: 2 },
    style: { background: "#112233", borderColor: "#445566" },
    text: { color: "#ffffff" },
  });
  const ctx = {
    tokens: defaultTokens.light,
    variant: "secondary" as const,
    size: "md" as const,
    state: {
      disabled: false,
      selected: false,
      color: "default" as const,
      selectable: true,
      removable: false,
    },
  };
  const resolvedRoot = resolvePartStyle("root", ctx, chipDefaults, merged);
  const resolvedLabel = resolvePartStyle("label", ctx, chipDefaults, merged);
  expect(resolvedRoot.style?.background).toBe("#112233");
  expect(resolvedRoot.style?.borderColor).toBe("#445566");
  expect(resolvedLabel.text?.color).toBe("#ffffff");
});

test("TagGroup supports single, multiple, and none selection modes", () => {
  const none = createTagGroupModel(() => ({ items, selectionMode: "none" }));
  expect(none.actions.select("ios", "user")).toBe("unavailable");
  expect(none.actions.toggle("ios", "user")).toBe("unavailable");

  const single = createTagGroupModel(() => ({
    items,
    selectionMode: "single",
    defaultValue: ["ios", "android"],
  }));
  expect(single.get()).toEqual(["ios"]);
  expect(single.actions.select("android", "user")).toBe("accepted");
  expect(single.get()).toEqual(["android"]);
  expect(single.actions.toggle("android", "user")).toBe("accepted");
  expect(single.get()).toEqual([]);

  const multi = createTagGroupModel(() => ({
    items,
    selectionMode: "multiple",
    defaultValue: ["ios"],
  }));
  expect(multi.actions.select("android", "agent")).toBe("accepted");
  expect(multi.get()).toEqual(["ios", "android"]);
  expect(multi.actions.toggle("ios", "api")).toBe("accepted");
  expect(multi.get()).toEqual(["android"]);
});

test("TagGroup respects disabled keys, missing keys, preventDefault, and controlled ownership", () => {
  const sources: ActionSource[] = [];
  const options: TagGroupOptions = {
    items,
    selectionMode: "multiple",
    disabledKeys: ["android"],
    value: ["ios"],
    onValueChange: (_, details) => sources.push(details.source),
  };
  const model = createTagGroupModel(() => options);
  expect(model.actions.toggle("web", "user")).toBe("disabled");
  expect(model.actions.toggle("android", "user")).toBe("disabled");
  expect(model.actions.toggle("missing", "user")).toBe("unavailable");
  expect(model.actions.toggle("ios", "agent")).toBe("requested");
  expect(model.get()).toEqual(["ios"]);

  options.onValueChange = (_, details) => details.preventDefault();
  expect(model.actions.toggle("ios", "user")).toBe("refused");

  options.disabled = true;
  expect(model.actions.toggle("ios", "api")).toBe("disabled");
  expect(sources).toEqual(["agent"]);
});

test("TagGroup handles removable tags, prunes uncontrolled selection, and attaches controller", () => {
  const removed: [string, ActionSource][] = [];
  const api = tagGroupPrimitive.createApi();
  const model = createTagGroupModel(() => ({
    items,
    selectionMode: "multiple",
    defaultValue: ["ios", "android"],
    onRemove: (key, details) => {
      if (key === "android") details.preventDefault();
      else removed.push([key, details.source]);
    },
  }));
  const detach = api.attach(model.actions);

  expect(api.current?.remove("web", "user")).toBe("disabled");
  expect(api.current?.remove("missing", "user")).toBe("unavailable");
  expect(api.current?.remove("android", "agent")).toBe("refused");
  expect(api.current?.remove("ios", "user")).toBe("accepted");
  expect(removed).toEqual([["ios", "user"]]);
  expect(model.get()).toEqual(["android"]);
  expect(normalizeTagKeys(["ios", "ios", "unknown"], "multiple", items)).toEqual(["ios"]);

  detach();
  expect(api.current).toBeUndefined();
});

test("removing an unselected uncontrolled tag keeps the selection snapshot identity", () => {
  const store = createTagGroupStore(() => ({
    items,
    selectionMode: "multiple",
    defaultValue: ["ios"],
    onRemove: () => {},
  }));
  const before = store.snapshot.getSnapshot();
  expect(store.remove("android", "user")).toBe("accepted");
  expect(store.snapshot.getSnapshot()).toBe(before);
  expect(store.remove("ios", "user")).toBe("accepted");
  expect(store.snapshot.getSnapshot()).toEqual([]);
});
