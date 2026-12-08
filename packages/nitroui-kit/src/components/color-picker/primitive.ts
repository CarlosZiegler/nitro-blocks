import {
  definePrimitive,
  type ActionSource,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createValueStore } from "../../core/value-store";

export type ColorSwatch = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type ColorPickerVariant = "default" | "outlined";
export type ColorPickerSize = "sm" | "md" | "lg";

export type ColorPickerState = {
  disabled: boolean;
  value: string;
  supportsAlpha: boolean;
};

export type ColorPickerActions = {
  setColor(hex: string, source?: ActionSource): ChangeStatus;
};

export type ColorPickerOptions = Omit<ValueOptions<string>, "onValueCommit"> & {
  supportsAlpha?: boolean;
  swatches?: readonly ColorSwatch[];
};

export const colorPickerPrimitive = definePrimitive<ColorPickerState, ColorPickerActions>()({
  parts: ["root", "label", "hint", "value", "well", "swatches", "swatch"],
});

export const DEFAULT_COLOR = "#0054C6";

export function normalizeHexColor(input: string, supportsAlpha: boolean): string | undefined {
  const trimmed = input.trim();
  const body = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  if (!/^[0-9a-fA-F]+$/.test(body)) return undefined;

  let expanded: string;
  if (body.length === 3) {
    expanded = `${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}`;
  } else if (body.length === 4) {
    expanded = `${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}${body[3]}${body[3]}`;
  } else if (body.length === 6 || body.length === 8) {
    expanded = body;
  } else {
    return undefined;
  }

  const upper = expanded.toUpperCase();
  if (!supportsAlpha) return `#${upper.slice(0, 6)}`;
  return `#${upper}`;
}

export function isValidHexColor(input: unknown): input is string {
  return typeof input === "string" && normalizeHexColor(input, true) !== undefined;
}

export function sameHexColor(a: string, b: string, supportsAlpha = true): boolean {
  const left = normalizeHexColor(a, supportsAlpha);
  const right = normalizeHexColor(b, supportsAlpha);
  if (!left || !right) return false;
  if (!supportsAlpha) return left === right;
  const fullLeft = left.length === 7 ? `${left}FF` : left;
  const fullRight = right.length === 7 ? `${right}FF` : right;
  return fullLeft === fullRight;
}

export function fallbackColor(options: ColorPickerOptions): string {
  const supportsAlpha = Boolean(options.supportsAlpha);
  const first = options.swatches?.find((swatch) => !swatch.disabled);
  if (first) {
    const normalized = normalizeHexColor(first.value, supportsAlpha);
    if (normalized) return normalized;
  }
  return DEFAULT_COLOR;
}

export function createColorPickerModel(options: () => ColorPickerOptions, changed = () => {}) {
  const value = createValueStore(() => {
    const current = options();
    const alpha = Boolean(current.supportsAlpha);
    return {
      ...current,
      value:
        current.value === undefined
          ? undefined
          : (normalizeHexColor(current.value, alpha) ?? fallbackColor(current)),
      defaultValue:
        current.defaultValue === undefined
          ? undefined
          : (normalizeHexColor(current.defaultValue, alpha) ?? fallbackColor(current)),
    };
  }, fallbackColor(options()));

  const get = () => {
    const current = options();
    return normalizeHexColor(value.get(), Boolean(current.supportsAlpha)) ?? fallbackColor(current);
  };

  function set(input: string, source: ActionSource = "api") {
    const current = options();
    if (current.disabled) return { status: "disabled" as const, next: get() };
    const alpha = Boolean(current.supportsAlpha);
    const normalized = normalizeHexColor(input, alpha);
    if (!normalized) {
      if (source === "user") changed();
      return { status: "refused" as const, next: get() };
    }
    const matchingSwatch = current.swatches?.find((swatch) =>
      sameHexColor(swatch.value, normalized, alpha),
    );
    if (matchingSwatch?.disabled) {
      if (source === "user") changed();
      return { status: "disabled" as const, next: get() };
    }
    const status = value.change(normalized, source);
    if (source === "user" || status === "accepted" || status === "requested") changed();
    return { status, next: normalized };
  }

  return {
    snapshot: value.snapshot,
    get,
    set,
    isCurrent: (expected: string) => sameHexColor(get(), expected, Boolean(options().supportsAlpha)),
    actions: {
      setColor: (hex, source) => set(hex, source).status,
    } satisfies ColorPickerActions,
  };
}
