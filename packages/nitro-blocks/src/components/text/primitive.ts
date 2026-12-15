import { textStyle } from "../../theme/type-style";
import { definePrimitive } from "../../core";
import type { ColorTokens, FontWeight, TextVariant, ThemeTokens } from "../../theme/tokens";

/** Any semantic color token. `foreground`, `muted`, `accent`, `success`, `warning` and `danger` are the usual ones. */
export type TextColor = keyof ColorTokens;
export type TextAlign = "start" | "center" | "end" | "justify";

export type TextState = {
  color: TextColor;
  weight: FontWeight | undefined;
  align: TextAlign | undefined;
  numberOfLines: number | undefined;
};
export type TextActions = Record<string, never>;

export const textPrimitive = definePrimitive<TextState, TextActions>()({ parts: ["root"] });

/** The NitroUI text props for a type-scale variant, a semantic color and optional overrides. */
export function resolveTextProps(tokens: ThemeTokens, variant: TextVariant, state: TextState) {
  return {
    ...textStyle(tokens, variant, tokens.colors[state.color], state.weight),
    textAlign: state.align,
    numberOfLines: state.numberOfLines,
  };
}
