import { describe, expect, test } from "bun:test";
import type { ActionDetails, ActionSource } from "../src/core";
import type { SettleChange } from "../src/core/use-settle-change";
import {
  createToggleGroupModel,
  createToggleItemController,
  createToggleModel,
  keysIdentity,
  notifyToggleSelection,
  sameKeys,
  toggleButtonGroupPrimitive,
  toggleButtonPrimitive,
  toggledKeys,
  type ToggleGroupOptions,
  type ToggleOptions,
} from "../src/components/toggle-button/primitive";
import {
  toggleButtonStyles,
  toggleMaterial,
  togglePalette,
} from "../src/components/toggle-button/styles";
import { defaultTokens } from "../src/theme/tokens";

test("a toggle button names its parts and the group its own", () => {
  expect(toggleButtonPrimitive.parts).toEqual(["root", "icon", "label"]);
  expect(toggleButtonGroupPrimitive.parts).toEqual(["group"]);
});

describe("createToggleModel", () => {
  test("an uncontrolled toggle flips, reports its source and re-renders once per change", () => {
    const changes: [boolean, ActionSource][] = [];
    let renders = 0;
    const options: ToggleOptions = {
      defaultPressed: false,
      onPressedChange: (pressed, details) => changes.push([pressed, details.source]),
    };
    const model = createToggleModel(() => options, () => (renders += 1));
    expect(model.actions.toggle("user")).toBe("accepted");
    expect(model.get()).toBe(true);
    expect(model.actions.setPressed(true, "agent")).toBe("accepted");
    expect(model.actions.toggle()).toBe("accepted");
    expect(model.get()).toBe(false);
    expect(changes).toEqual([
      [true, "user"],
      [false, "api"],
    ]);
    expect(renders).toBe(2);
  });

  test("a controlled toggle requests the change and waits for its owner", () => {
    const options: ToggleOptions = { pressed: false, onPressedChange: () => {} };
    let renders = 0;
    const model = createToggleModel(() => options, () => (renders += 1));
    expect(model.actions.toggle("user")).toBe("requested");
    expect(model.get()).toBe(false);
    options.pressed = true;
    expect(model.get()).toBe(true);
    expect(renders).toBe(0);
  });

  test("preventDefault declines and disabled refuses before the handler runs", () => {
    const options: ToggleOptions = { onPressedChange: (_, details) => details.preventDefault() };
    const model = createToggleModel(() => options, () => {});
    expect(model.actions.toggle("user")).toBe("refused");
    expect(model.get()).toBe(false);
    options.disabled = true;
    options.onPressedChange = () => {
      throw new Error("Unexpected change");
    };
    expect(model.actions.toggle("agent")).toBe("disabled");
  });
});

test("selection feedback waits for a controlled owner to apply a touch request", async () => {
  const options: ToggleOptions = { pressed: false };
  const model = createToggleModel(() => options, () => {});
  const played: boolean[] = [];
  const tick = () => played.push(model.get());
  const settle: SettleChange = async (status, requested, read) => {
    if (status !== "requested") return status;
    await Promise.resolve();
    return Object.is(read(), requested) ? "accepted" : "refused";
  };

  await notifyToggleSelection(false, model.actions.toggle("user"), model.get, settle, tick);
  expect(played).toEqual([]);
  const accepted = notifyToggleSelection(false, model.actions.toggle("user"), model.get, settle, tick);
  expect(played).toEqual([]);
  options.pressed = true;
  await accepted;
  expect(played).toEqual([true]);
  notifyToggleSelection(true, model.actions.setPressed(true, "user"), model.get, settle, tick);
  expect(played).toEqual([true]);
});

describe("toggledKeys", () => {
  test("single selection replaces, and releases unless the selection must stay", () => {
    expect(toggledKeys([], "bold", "single", false)).toEqual(["bold"]);
    expect(toggledKeys(["bold"], "italic", "single", false)).toEqual(["italic"]);
    expect(toggledKeys(["bold"], "bold", "single", false)).toEqual([]);
    expect(toggledKeys(["bold"], "bold", "single", true)).toEqual(["bold"]);
  });

  test("multiple selection adds and removes, keeping the last one when required", () => {
    expect(toggledKeys(["bold"], "italic", "multiple", false)).toEqual(["bold", "italic"]);
    expect(toggledKeys(["bold", "italic"], "bold", "multiple", false)).toEqual(["italic"]);
    expect(toggledKeys(["bold"], "bold", "multiple", true)).toEqual(["bold"]);
  });

  test("key sets compare without order", () => {
    expect(sameKeys(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameKeys(["a"], ["a", "b"])).toBe(false);
    expect(keysIdentity(["b", "a"])).toBe(keysIdentity(["a", "b"]));
    expect(keysIdentity(["a\u0000b"])).not.toBe(keysIdentity(["a", "b"]));
    expect(keysIdentity([])).not.toBe(keysIdentity([""]));
  });
});

describe("createToggleGroupModel", () => {
  const registry = (disabled: string[] = []) => {
    const keys = ["bold", "italic", "underline", "strike"];
    return { has: (key: string) => keys.includes(key), isDisabled: (key: string) => disabled.includes(key) };
  };

  test("toggles one item at a time in single mode, once per interaction", () => {
    const changes: (readonly string[])[] = [];
    let renders = 0;
    const options: ToggleGroupOptions = {
      selectionMode: "single",
      defaultValue: ["bold"],
      onValueChange: (value) => changes.push(value),
    };
    const model = createToggleGroupModel(() => options, registry(), () => (renders += 1));
    expect(model.get()).toEqual(["bold"]);
    expect(model.actions.toggle("italic", "user")).toBe("accepted");
    expect(model.get()).toEqual(["italic"]);
    expect(model.actions.toggle("italic", "user")).toBe("accepted");
    expect(model.get()).toEqual([]);
    expect(changes).toEqual([["italic"], []]);
    expect(renders).toBe(2);
  });

  test("select replaces the set and refuses what the mode cannot hold", () => {
    const options: ToggleGroupOptions = { selectionMode: "multiple", disallowEmptySelection: true, defaultValue: ["bold"] };
    const model = createToggleGroupModel(() => options, registry(["strike"]), () => {});
    expect(model.actions.select(["italic", "underline", "italic"], "agent")).toBe("accepted");
    expect(model.get()).toEqual(["italic", "underline"]);
    expect(model.actions.select([], "agent")).toBe("refused");
    expect(model.actions.select(["missing"], "agent")).toBe("unavailable");
    expect(model.actions.select(["italic", "strike"], "agent")).toBe("disabled");
    expect(model.actions.toggle("strike", "user")).toBe("disabled");
    expect(model.actions.toggle("missing", "api")).toBe("unavailable");
    options.selectionMode = "single";
    expect(model.actions.select(["bold", "italic"], "api")).toBe("refused");
    expect(model.get()).toEqual(["italic"]);
  });

  test.each(["single", "multiple"] as const)("refuses to release the last item in %s mode", (selectionMode) => {
    const changes: (readonly string[])[] = [];
    const options: ToggleGroupOptions = {
      selectionMode,
      defaultValue: ["bold"],
      disallowEmptySelection: true,
      onValueChange: (value) => changes.push(value),
    };
    const model = createToggleGroupModel(() => options, registry(), () => {});
    const item = createToggleItemController(createToggleModel(() => ({}), () => {}), () => ({
      key: "bold",
      member: { disabled: options.disabled ?? false, get: model.get, toggle: model.actions.toggle },
    }));
    expect(model.actions.toggle("bold")).toBe("refused");
    expect(model.actions.select([])).toBe("refused");
    expect(item.controller.toggle()).toBe("refused");
    expect(item.controller.setPressed(false)).toBe("refused");
    expect(item.controller.setPressed(true)).toBe("accepted");
    expect(item.read()).toBe(true);
    expect(model.get()).toEqual(["bold"]);
    expect(changes).toEqual([]);
    options.disabled = true;
    expect(model.actions.toggle("bold")).toBe("disabled");
    expect(model.actions.select([])).toBe("disabled");
    expect(item.controller.toggle()).toBe("disabled");
    expect(item.controller.setPressed(false)).toBe("disabled");
  });

  test("initial and controlled keys follow the current selection mode", () => {
    const options: ToggleGroupOptions = { selectionMode: "single", defaultValue: ["bold", "italic"] };
    const model = createToggleGroupModel(() => options, registry(), () => {});
    expect(model.get()).toEqual(["bold"]);
    options.selectionMode = "multiple";
    options.value = ["italic", "italic", "underline"];
    expect(model.get()).toEqual(["italic", "underline"]);
  });

  test("a disabled selection stays pressed until its owner changes it", () => {
    const changes: (readonly string[])[] = [];
    const options: ToggleGroupOptions = {
      selectionMode: "single",
      defaultValue: ["bold"],
      onValueChange: (value) => changes.push(value),
    };
    const model = createToggleGroupModel(() => options, registry(["bold"]), () => {});
    expect(model.actions.toggle("italic", "user")).toBe("disabled");
    expect(model.actions.toggle("italic", "agent")).toBe("disabled");
    expect(model.actions.select(["italic"], "agent")).toBe("disabled");
    expect(model.get()).toEqual(["bold"]);
    expect(changes).toEqual([]);
  });

  test("a controlled group requests changes; preventDefault and disabled decline", () => {
    const sources: ActionSource[] = [];
    const options: ToggleGroupOptions = {
      selectionMode: "multiple",
      value: ["bold"],
      onValueChange: (_, details: ActionDetails) => sources.push(details.source),
    };
    const model = createToggleGroupModel(() => options, registry(), () => {
      throw new Error("A controlled group never re-renders itself");
    });
    expect(model.actions.toggle("italic", "user")).toBe("requested");
    expect(model.get()).toEqual(["bold"]);
    expect(model.actions.select(["bold"], "agent")).toBe("accepted");
    options.onValueChange = (_, details) => details.preventDefault();
    expect(model.actions.toggle("italic", "user")).toBe("refused");
    options.disabled = true;
    expect(model.actions.toggle("italic", "user")).toBe("disabled");
    expect(sources).toEqual(["user"]);
  });
});

describe("toggle styles", () => {
  const tokens = defaultTokens.light;
  const { colors } = tokens;
  const context = (variant: "default" | "outline" | "glass", pressed: boolean, iconOnly = false) => ({
    tokens,
    variant,
    size: "md" as const,
    state: { disabled: false, pressed, iconOnly },
  });

  test("pressed items take the accent, unpressed stay neutral", () => {
    expect(togglePalette(colors, "default", true)).toEqual({ fill: colors.accent, foreground: colors.accentForeground });
    expect(togglePalette(colors, "default", false)).toEqual({ fill: colors.default, foreground: colors.defaultForeground });
    expect(togglePalette(colors, "outline", true).border).toBe(colors.accent);
    expect(togglePalette(colors, "outline", false).fill).toBe("transparent");
    expect(toggleButtonStyles.label?.(context("default", true)).text?.color).toBe(colors.accentForeground);
  });

  test("glass tints the pressed item with the accent and falls back to solid fills", () => {
    expect(toggleMaterial(colors, "glass", true)).toEqual({ tint: colors.accent, fallback: { background: colors.accent } });
    expect(toggleMaterial(colors, "glass", false)).toEqual({ tint: undefined, fallback: { background: colors.default } });
    expect(toggleMaterial(colors, "default", true)).toBeUndefined();
  });

  test("an icon-only toggle is a square of the control height", () => {
    const root = toggleButtonStyles.root?.(context("default", false, true));
    expect(root?.layout?.paddingHorizontal).toBe(0);
    expect(root?.layout?.minWidth).toBe(tokens.control.md);
    expect(root?.layout?.minHeight).toBe(tokens.control.md);
  });
});
