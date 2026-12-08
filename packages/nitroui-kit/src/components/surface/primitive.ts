import { definePrimitive } from "../../core";
import type { RadiusToken, SpacingToken, ThemeTokens } from "../../theme/tokens";

export type SurfaceVariant = "default" | "secondary" | "tertiary";
export type SurfaceState = { shadow: boolean; radius: RadiusToken; padding: SpacingToken };
export type SurfaceActions = Record<string, never>;

export const surfacePrimitive = definePrimitive<SurfaceState, SurfaceActions>()({ parts: ["root"] });

const fills = {
  default: "surface",
  secondary: "surfaceSecondary",
  tertiary: "surfaceTertiary",
} as const satisfies Record<SurfaceVariant, keyof ThemeTokens["colors"]>;

/** The token fill for each elevation step. */
export function surfaceFill(tokens: ThemeTokens, variant: SurfaceVariant) {
  return tokens.colors[fills[variant]];
}

/** The surface shadow where the theme defines one (light mode); dark mode separates by fill. */
export function surfaceShadow(tokens: ThemeTokens, shadow: boolean) {
  return shadow && tokens.shadow.surface.length > 0 ? tokens.shadow.surface : undefined;
}
