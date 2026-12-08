import { createContext, createElement, useContext, useMemo, useRef, type ReactNode } from "react";
import type { SharedViewProps, TextProps } from "nitro-ui-renderer";
import type { ComponentThemes, ResolvedThemeTokens } from "../theme";
import type { ComponentTheme, ThemePartStyle } from "../theme/components";
import { textStyle } from "../theme/type-style";
import { setHostTextMetrics, textScalingOf, unscaledFontSize } from "../theme/dynamic-type";

export type PartProps<Part extends string> = { part?: Part };

export interface NativePartStyle {
  layout?: SharedViewProps["layout"];
  style?: SharedViewProps["style"];
  text?: Pick<
    TextProps,
    "color" | "font" | "fontSize" | "fontWeight" | "lineHeight" | "textAlign" | "numberOfLines"
  >;
}

export type StyleContext<Variant extends string, Size extends string, State> = {
  tokens: ResolvedThemeTokens;
  variant: Variant;
  size: Size;
  state: State;
};

export type PartStyles<
  Part extends string,
  Variant extends string,
  Size extends string,
  State,
> = Partial<Record<Part, (context: StyleContext<Variant, Size, State>) => NativePartStyle>>;

type Family = keyof ComponentThemes;

function themedLayer(
  previous: NativePartStyle,
  input: ThemePartStyle | undefined,
  tokens: ResolvedThemeTokens,
): NativePartStyle {
  if (input === undefined) return previous;
  const { variant, ...text } = input.text ?? {};
  const scale = textScalingOf(tokens)?.factors;
  const factor = scale?.[variant ?? "body"] ?? 1;
  const typography = variant === undefined ? undefined : textStyle(tokens, variant, undefined, text.fontWeight);
  return {
    layout: { ...previous.layout, ...input.layout },
    style: { ...previous.style, ...input.style },
    text: {
      ...previous.text,
      ...(typography && {
        ...typography,
        color: previous.text?.color ?? typography.color,
        // A system-font role also clears any font from a less specific layer.
        font: typography.font,
      }),
      ...text,
      ...(text.fontSize !== undefined && { fontSize: text.fontSize * factor }),
      ...(text.lineHeight !== undefined && { lineHeight: text.lineHeight * factor }),
    },
  };
}

export function resolvePartStyle<
  Part extends string,
  Variant extends string,
  Size extends string,
  State,
>(
  part: Part,
  context: StyleContext<Variant, Size, State>,
  defaults: PartStyles<NoInfer<Part>, NoInfer<Variant>, NoInfer<Size>, NoInfer<State>> | undefined,
  styles: PartStyles<NoInfer<Part>, NoInfer<Variant>, NoInfer<Size>, NoInfer<State>> | undefined,
  family?: Family,
): NativePartStyle {
  const { tokens, variant, size: componentSize } = context;
  // The family key and renderer's part/style types are paired at each component entry point.
  const recipe = (family === undefined ? undefined : tokens.components?.[family]) as ComponentTheme<Part, Variant, Size> | undefined;
  let base = defaults?.[part]?.(context) ?? {};
  base = themedLayer(base, recipe?.parts?.[part], tokens);
  base = themedLayer(base, recipe?.variants?.[variant]?.[part], tokens);
  base = themedLayer(base, recipe?.sizes?.[componentSize]?.[part], tokens);
  const override = styles?.[part]?.(context);
  const text = { ...base?.text, ...override?.text };
  const scaling = textScalingOf(tokens);
  if (scaling !== undefined && (text.fontSize !== undefined || text.lineHeight !== undefined)) {
    // When the native host scales itself, undo the body factor on sizes that already scaled.
    // A literal instance override stays at its original size for the host to scale.
    let atDefault: NativePartStyle["text"];
    setHostTextMetrics(text, (metric) => {
      atDefault ??= resolvePartStyle(
        part, { ...context, tokens: { ...tokens, text: scaling.text } }, defaults, styles, family,
      ).text;
      const value = text[metric]!;
      return atDefault?.[metric] === value ? value : unscaledFontSize(value, scaling.factors);
    });
  }
  return {
    layout: { ...base?.layout, ...override?.layout },
    style: { ...base?.style, ...override?.style },
    text,
  };
}

export function createParts<Part extends string, Instance>(name: string) {
  const Context = createContext<Instance | undefined>(undefined);
  return {
    Provider({ instance, children }: { instance: Instance; children: ReactNode }) {
      return createElement(Context.Provider, { value: instance }, children);
    },
    usePart(props: PartProps<Part>, defaultPart: Part): { instance: Instance; part: Part } {
      const instance = useContext(Context);
      if (instance === undefined) throw new Error(`${name} parts must be inside ${name}.Root.`);
      return { instance, part: props.part ?? defaultPart };
    },
  };
}

/** Keep the previous object while every field is the same, so memoized work can key on it. */
export function useShallowStable<Value extends object>(value: Value): Value {
  const previous = useRef(value);
  if (!shallowEqual(previous.current, value)) previous.current = value;
  return previous.current;
}

export function shallowEqual(a: object, b: object): boolean {
  if (Object.is(a, b)) return true;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => Object.hasOwn(right, key) && Object.is(left[key], right[key]));
}

export type PartStyleResolver<Part extends string> = (part: Part) => NativePartStyle;

/** Resolve each part once per context and cache it until the context changes. */
export function createStyleResolver<
  Part extends string,
  Variant extends string,
  Size extends string,
  State,
>(
  context: StyleContext<Variant, Size, State>,
  defaults: PartStyles<NoInfer<Part>, NoInfer<Variant>, NoInfer<Size>, NoInfer<State>> | undefined,
  styles: PartStyles<NoInfer<Part>, NoInfer<Variant>, NoInfer<Size>, NoInfer<State>> | undefined,
  family?: Family,
): PartStyleResolver<Part> {
  const cache = new Map<Part, NativePartStyle>();
  return (part) => {
    let resolved = cache.get(part);
    if (resolved === undefined) {
      resolved = resolvePartStyle(part, context, defaults, styles, family);
      cache.set(part, resolved);
    }
    return resolved;
  };
}

/**
 * The memoized style resolver for one mounted component. It changes only when the tokens,
 * variant, size, a state field or the `styles` prop changes. Pass a hoisted or memoized
 * `styles` object so consumer renders do not invalidate it.
 */
export function usePartStyles<
  Part extends string,
  Variant extends string,
  Size extends string,
  State extends object,
>(
  tokens: ResolvedThemeTokens,
  variant: Variant,
  size: Size,
  state: State,
  defaults: PartStyles<NoInfer<Part>, NoInfer<Variant>, NoInfer<Size>, NoInfer<State>> | undefined,
  styles: PartStyles<NoInfer<Part>, NoInfer<Variant>, NoInfer<Size>, NoInfer<State>> | undefined,
  family?: Family,
): { context: StyleContext<Variant, Size, State>; style: PartStyleResolver<Part> } {
  const stableState = useShallowStable(state);
  return useMemo(() => {
    const context = { tokens, variant, size, state: stableState };
    return { context, style: createStyleResolver<Part, Variant, Size, State>(context, defaults, styles, family) };
  }, [tokens, variant, size, stableState, defaults, styles, family]);
}
