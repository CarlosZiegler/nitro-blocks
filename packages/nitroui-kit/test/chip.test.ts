import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { defaultTokens } from "../src/theme";
import {
  chipPrimitive,
  createChipModel,
  normalizeRemoveConfirmation,
  removeChip,
  toggleChip,
  type ChipModelOptions,
} from "../src/components/chip/primitive";
import { chipDefaults, chipMetrics, resolveChipColors } from "../src/components/chip/chip-styles";

test("Chip only reserves remove-slot spacing when the root renders a remove slot", () => {
  const tokens = defaultTokens.light;
  const layout = (hasRemoveSlot: boolean) => chipDefaults.root?.({
    tokens,
    variant: "primary",
    size: "md",
    state: {
      disabled: false,
      selected: false,
      color: "default",
      selectable: true,
      removable: true,
      hasRemoveSlot,
    },
  }).layout;
  expect(layout(false)).toMatchObject({
    paddingLeft: chipMetrics.md.padding,
    paddingRight: chipMetrics.md.padding,
    gap: chipMetrics.md.gap,
  });
  expect(layout(true)).toMatchObject({
    paddingLeft: 0,
    paddingRight: tokens.spacing.xxs,
    gap: 0,
  });
});

test("a filter chip toggles through the shared controller and respects cancellation", () => {
  const sources: ActionSource[] = [];
  const state = { disabled: false, selected: false };
  expect(
    toggleChip(state, "agent", (details) => {
      sources.push(details.source);
    }),
  ).toBe("accepted");
  expect(toggleChip(state, "api", (details) => details.preventDefault())).toBe("refused");
  expect(toggleChip({ disabled: true, selected: true }, "user", () => {
    throw new Error("Unexpected toggle");
  })).toBe("disabled");
  expect(sources).toEqual(["agent"]);
});

test("a controlled chip model returns requested until the owner commits and refuses handler-less toggles", () => {
  const sources: ActionSource[] = [];
  const options: ChipModelOptions = {
    selected: false,
    onToggle: (_, details) => sources.push(details.source),
  };
  const model = createChipModel(() => options);
  expect(model.getSelected()).toBe(false);
  expect(model.actions.toggle("agent")).toBe("requested");
  expect(model.getSelected()).toBe(false);

  options.onToggle = (_, details) => details.preventDefault();
  expect(model.actions.toggle("api")).toBe("refused");

  options.onToggle = undefined;
  expect(model.actions.toggle("api")).toBe("unavailable");

  options.disabled = true;
  expect(model.actions.toggle("api")).toBe("disabled");
  expect(sources).toEqual(["agent"]);
});

test("remove confirmation preserves localized copy and requires all three fields", () => {
  const confirmation = {
    message: "Design entfernen?",
    approveLabel: "Entfernen",
    cancelLabel: "Abbrechen",
  };
  expect(normalizeRemoveConfirmation(undefined)).toBeUndefined();
  expect(normalizeRemoveConfirmation(confirmation)).toEqual(confirmation);
  expect(normalizeRemoveConfirmation(() => confirmation)).toEqual(confirmation);
  expect(normalizeRemoveConfirmation({ ...confirmation, message: "" })).toBeUndefined();
  expect(normalizeRemoveConfirmation({ ...confirmation, approveLabel: " " })).toBeUndefined();
  expect(normalizeRemoveConfirmation({ ...confirmation, cancelLabel: "" })).toBeUndefined();
});

test("a removable chip removes once while enabled", () => {
  const sources: ActionSource[] = [];
  expect(
    removeChip({ disabled: false, selected: false }, "user", (details) => {
      sources.push(details.source);
    }),
  ).toBe("accepted");
  expect(removeChip({ disabled: true, selected: false }, "agent")).toBe("disabled");
  expect(sources).toEqual(["user"]);
});

test("a filter chip without a toggle handler is unavailable", () => {
  expect(toggleChip({ disabled: false, selected: false }, "api")).toBe("unavailable");
});

test("chip colors resolve semantic tokens across variants, intents, and selected state", () => {
  const { colors } = defaultTokens.light;
  const base = { disabled: false, selected: false, color: "default" as const, selectable: true, removable: false };
  expect(resolveChipColors(colors, "primary", base).background).toBe(colors.default);
  expect(resolveChipColors(colors, "primary", { ...base, selected: true }).background).toBe(
    colors.accent,
  );
  expect(resolveChipColors(colors, "soft", { ...base, color: "success" })).toMatchObject({
    background: colors.successSoft,
    foreground: colors.successSoftForeground,
  });
  expect(resolveChipColors(colors, "tertiary", { ...base, color: "danger" })).toMatchObject({
    background: "transparent",
    borderColor: colors.danger,
    foreground: colors.danger,
  });
});

test("chip controller attaches and detaches cleanly", () => {
  const api = chipPrimitive.createApi();
  const detach = api.attach({
    toggle: () => "accepted",
    remove: () => "accepted",
  });
  expect(api.current?.toggle("api")).toBe("accepted");
  detach();
  expect(api.current).toBeUndefined();
});
