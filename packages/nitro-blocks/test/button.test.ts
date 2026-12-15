import { describe, expect, test } from "bun:test";
import { createRegistry } from "../src/agent/registry";
import type { ActionSource } from "../src/core";
import { buttonAgentActions, buttonPrimitive, createPressGate, pressButton } from "../src/components/button/primitive";
import {
  buttonMaterial,
  buttonPalette,
  buttonStyles,
  type ButtonSize,
  type ButtonVariant,
} from "../src/components/button/styles";
import { defaultTokens } from "../src/theme/tokens";

test("a button names its five parts", () => {
  expect(buttonPrimitive.parts).toEqual(["root", "leading", "label", "trailing", "busyIndicator"]);
});

test("destructive buttons stay discoverable and require confirmation for an agent press", async () => {
  const prompt = { message: "Delete draft?", approveLabel: "Delete", cancelLabel: "Cancel" };
  const prompts: typeof prompt[] = [];
  const sources: ActionSource[] = [];
  const registry = createRegistry((confirmation) => {
    prompts.push(confirmation);
    return { approved: Promise.resolve(true), cancel() {} };
  });
  registry.setForeground("editor");
  const state = { disabled: false, busy: false };
  const controller = {
    press: (source: ActionSource = "api") =>
      pressButton(state, source, (details) => sources.push(details.source)),
  };
  for (const [component, variant] of [
    ["Button", "danger"], ["Button", "danger-soft"], ["IconButton", "danger"],
  ] as const) {
    let actions = buttonAgentActions(variant, controller);
    const unregister = registry.register("editor", [], () => ({
      component, role: "button", name: "Delete draft", state, actions,
    }));
    const [entry] = registry.snapshot();
    expect(entry).toMatchObject({ component, role: "button", name: "Delete draft", state, actions: [] });
    const steps = [{ ref: entry!.ref, action: "press" }];
    expect(await registry.act({ steps })).toEqual([{ status: "unavailable" }]);
    expect(controller.press()).toBe("accepted");
    actions = buttonAgentActions(variant, controller, prompt);
    expect(registry.snapshot()[0]?.actions).toEqual([{ name: "press", confirm: true }]);
    expect(await registry.act({ steps })).toEqual([{ status: "accepted" }]);
    unregister();
  }
  expect(sources).toEqual(["api", "agent", "api", "agent", "api", "agent"]);
  expect(prompts).toEqual([prompt, prompt, prompt]);
  expect(buttonAgentActions("primary", controller)?.press.confirm).toBeUndefined();
});

test("a button delivers one press with its source and respects cancellation", () => {
  const sources: ActionSource[] = [];
  const state = { disabled: false, busy: false };
  expect(
    pressButton(state, "agent", (details) => {
      sources.push(details.source);
    }),
  ).toBe("accepted");
  expect(pressButton(state, "api", (details) => details.preventDefault())).toBe("refused");
  expect(sources).toEqual(["agent"]);
});

test("disabled and busy buttons refuse activation", () => {
  const onPress = () => {
    throw new Error("Unexpected activation");
  };
  expect(pressButton({ disabled: true, busy: false }, "user", onPress)).toBe("disabled");
  expect(pressButton({ disabled: false, busy: true }, "agent", onPress)).toBe("disabled");
});

test("an async press keeps the button pending and refuses duplicates until it settles", async () => {
  const pendingChanges: boolean[] = [];
  const gate = createPressGate((pending) => pendingChanges.push(pending));
  const state = { disabled: false, busy: false };
  let finish: () => void = () => {};
  let presses = 0;
  const save = () => {
    presses += 1;
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  };

  expect(gate.press(state, "user", save)).toBe("accepted");
  expect(gate.pending).toBe(true);
  expect(gate.press(state, "user", save)).toBe("disabled");
  expect(gate.press(state, "agent", save)).toBe("disabled");
  expect(presses).toBe(1);
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(gate.pending).toBe(false);
  expect(pendingChanges).toEqual([true, false]);
  expect(gate.press(state, "api", save)).toBe("accepted");
  expect(presses).toBe(2);
});

test("a synchronous or cancelled press never leaves the button pending", () => {
  const gate = createPressGate(() => {
    throw new Error("Unexpected pending change");
  });
  const state = { disabled: false, busy: false };
  expect(gate.press(state, "user", () => {})).toBe("accepted");
  expect(
    gate.press(state, "user", (details) => {
      details.preventDefault();
      return Promise.reject(new Error("Cancelled press"));
    }),
  ).toBe("refused");
  expect(gate.pending).toBe(false);
  expect(gate.press({ disabled: false, busy: true }, "user", () => {})).toBe("disabled");
});

test("the press gate blocks reentry and recovers after a synchronous failure", () => {
  const gate = createPressGate(() => {});
  const state = { disabled: false, busy: false };
  const error = new Error("Synchronous failure");
  expect(() =>
    gate.press(state, "user", () => {
      expect(gate.press(state, "api", () => {})).toBe("disabled");
      throw error;
    }),
  ).toThrow(error);
  expect(gate.press(state, "api", () => {})).toBe("accepted");
});

test("feedback follows accepted presses only and carries the source", () => {
  const gate = createPressGate(() => {});
  const felt: ActionSource[] = [];
  const feel = (source: ActionSource) => felt.push(source);
  const enabled = { disabled: false, busy: false };
  gate.press(enabled, "user", () => {}, feel);
  gate.press(enabled, "agent", () => {}, feel);
  gate.press({ disabled: true, busy: false }, "user", () => {}, feel);
  gate.press(enabled, "user", (details) => details.preventDefault(), feel);
  expect(felt).toEqual(["user", "agent"]);
});

test("a failed press ends the pending state and leaves the failure with its handler", async () => {
  const unhandled: unknown[] = [];
  const record = (reason: unknown) => {
    unhandled.push(reason);
  };
  process.on("unhandledRejection", record);
  const pendingChanges: boolean[] = [];
  const gate = createPressGate((pending) => pendingChanges.push(pending));
  const failure = new Error("Save failed");
  const handled: unknown[] = [];

  const status = gate.press({ disabled: false, busy: false }, "user", () => {
    const work = Promise.reject(failure);
    work.catch((error: unknown) => handled.push(error));
    return work;
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  process.off("unhandledRejection", record);

  expect(status).toBe("accepted");
  expect(handled).toEqual([failure]);
  expect(unhandled).toEqual([]);
  expect(pendingChanges).toEqual([true, false]);
  expect(gate.pending).toBe(false);
});

test("a thenable that throws while starting still releases the press gate", async () => {
  const gate = createPressGate(() => {});
  const state = { disabled: false, busy: false };
  const thenable = {
    then() {
      throw new Error("Save failed");
    },
  };

  expect(gate.press(state, "user", () => thenable)).toBe("accepted");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(gate.press(state, "user", () => {})).toBe("accepted");
});

describe("button styles", () => {
  const tokens = defaultTokens.light;
  const { colors } = tokens;
  const variants: ButtonVariant[] = [
    "primary",
    "secondary",
    "tertiary",
    "outline",
    "ghost",
    "danger",
    "danger-soft",
    "glass",
    "glass-prominent",
  ];
  const context = (variant: ButtonVariant, size: ButtonSize = "md", disabled = false) => ({
    tokens,
    variant,
    size,
    state: { disabled, busy: false },
  });

  test("each variant names its intent with semantic colors", () => {
    expect(buttonPalette(colors, "primary")).toEqual({ fill: colors.accent, foreground: colors.accentForeground });
    expect(buttonPalette(colors, "secondary")).toEqual({
      fill: colors.accentSoft,
      foreground: colors.accentSoftForeground,
    });
    expect(buttonPalette(colors, "danger")).toEqual({ fill: colors.danger, foreground: colors.dangerForeground });
    expect(buttonPalette(colors, "danger-soft")).toEqual({
      fill: colors.dangerSoft,
      foreground: colors.dangerSoftForeground,
    });
    expect(buttonPalette(colors, "outline").border).toBe(colors.border);
    expect(buttonPalette(colors, "ghost").fill).toBe("transparent");
  });

  test("glass variants draw glass with the solid equivalent as their fallback", () => {
    expect(buttonMaterial(colors, "primary")).toBeUndefined();
    expect(buttonMaterial(colors, "glass")).toEqual({
      tint: undefined,
      fallback: { background: buttonPalette(colors, "tertiary").fill },
    });
    expect(buttonMaterial(colors, "glass-prominent")).toEqual({
      tint: colors.accent,
      fallback: { background: colors.accent },
    });
    expect(buttonPalette(colors, "glass-prominent").foreground).toBe(colors.accentForeground);
  });

  test("only outline and ghost have transparent surfaces", () => {
    for (const variant of variants) {
      expect(buttonStyles.root?.(context(variant)).style?.background === "transparent").toBe(
        variant === "outline" || variant === "ghost",
      );
    }
  });

  test("sizes follow the control heights as capsules, and only outline draws a border", () => {
    for (const size of ["sm", "md", "lg"] as const) {
      const root = buttonStyles.root?.(context("primary", size));
      expect(root?.layout?.minHeight).toBe(tokens.control[size]);
      expect(root?.style?.cornerRadius).toBe(tokens.control[size] / 2);
    }
    expect(buttonStyles.root?.(context("outline")).layout?.borderWidth).toBe(1);
    expect(buttonStyles.root?.(context("primary")).layout?.borderWidth).toBe(0);
  });

  test("disabled dims with the token; the label keeps the variant's foreground", () => {
    expect(buttonStyles.root?.(context("primary", "md", true)).style?.opacity).toBe(tokens.opacity.disabled);
    expect(buttonStyles.root?.(context("primary")).style?.opacity).toBe(1);
    for (const variant of variants) {
      expect(buttonStyles.label?.(context(variant)).text?.color).toBe(buttonPalette(colors, variant).foreground);
    }
    expect(buttonStyles.label?.(context("primary", "sm")).text?.fontSize).toBe(tokens.text.subheadline.fontSize);
  });

  test("dark mode keeps legible pairs", () => {
    const dark = defaultTokens.dark.colors;
    expect(buttonPalette(dark, "primary")).toEqual({ fill: dark.accent, foreground: dark.accentForeground });
    expect(buttonPalette(dark, "glass").foreground).toBe(dark.defaultForeground);
  });
});
