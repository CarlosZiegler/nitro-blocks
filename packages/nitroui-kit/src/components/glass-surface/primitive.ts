import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";
import type { Material, RadiusToken, SpacingToken } from "../../theme";

/** The material: Liquid Glass (`regular` or the more transparent `clear`) or always `solid`. */
export type ToolbarVariant = "regular" | "clear" | "solid";
export type ToolbarSize = "sm" | "md" | "lg";
export type ToolbarState = {
  /** Liquid Glass is drawn; false means the opaque token fallback. */
  glass: boolean;
  disabled: boolean;
  /** The action is the bar's primary one and carries the accent tint. */
  prominent: boolean;
  /** The action shares a capsule with its group or the bar. */
  grouped: boolean;
};
export type ToolbarActions = Record<string, never>;
export type ToolbarActionActions = { press(source?: ActionSource): ActionStatus };
export type GlassSurfaceState = {
  glass: boolean;
  interactive: boolean;
  radius: RadiusToken;
  padding: SpacingToken;
};

export const glassSurfacePrimitive = definePrimitive<GlassSurfaceState, Record<string, never>>()({
  parts: ["root"],
});

export const toolbarPrimitive = definePrimitive<ToolbarState, ToolbarActions>()({
  parts: ["root", "leading", "title", "subtitle", "trailing", "group", "action", "actionLabel"],
});

export const toolbarActionPrimitive = definePrimitive<ToolbarState, ToolbarActionActions>()({
  parts: ["action"],
});

/** Glass is drawn when the theme draws it and the variant is not `solid`. */
export function toolbarPaintsGlass(variant: ToolbarVariant, material: Material) {
  return variant !== "solid" && material === "glass";
}

export function pressToolbarAction(
  disabled: boolean,
  source: ActionSource,
  onPress?: (details: ActionDetails) => void,
) {
  return activate(disabled, source, onPress);
}
