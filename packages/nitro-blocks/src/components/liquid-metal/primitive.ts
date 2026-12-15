import { definePrimitive } from "../../core";

/** `fill` covers the surface; `border` draws a metal ring around content on its own surface. */
export type LiquidMetalVariant = "fill" | "border";
/** One size: the metal takes the root's layout. */
export type LiquidMetalSize = "content";

export type LiquidMetalState = {
  readonly variant: LiquidMetalVariant;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface LiquidMetalActions {
  getState(): LiquidMetalState;
}

export const liquidMetalPrimitive = definePrimitive<LiquidMetalState, LiquidMetalActions>()({
  parts: ["root"],
});

export function liquidMetalStage(variant: LiquidMetalVariant): number {
  return variant === "border" ? 1 : 0;
}

/** No tint: the shader reads a transparent first color as plain metal. */
export const LIQUID_METAL_UNTINTED = "#FFFFFF00";
