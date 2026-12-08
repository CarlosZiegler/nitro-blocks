import { definePrimitive } from "../../core";
import type { TextVariant } from "../../theme";

export type EmptyStateSize = "compact" | "regular";
export type EmptyStateVariant = "plain";

export type EmptyStateState = {
  readonly size: EmptyStateSize;
};

export interface EmptyStateActions {
  getState(): EmptyStateState;
}

export const emptyStatePrimitive = definePrimitive<EmptyStateState, EmptyStateActions>()({
  parts: ["root", "icon", "title", "description", "actions", "primary", "secondary"],
});

/** The description uses the available width and never asks for more than 280 points. */
export function emptyStateDescriptionLayout(): {
  width: "100%";
  maxWidth: number;
  alignSelf: "center";
} {
  return { width: "100%", maxWidth: 280, alignSelf: "center" };
}

/** Text shown in the tile when `Icon` has no SF Symbol. */
export function emptyStateFallbackGlyph(symbol: string): string {
  if (symbol === "tray") return "∅";
  return "•";
}

export function emptyStateMetrics(size: EmptyStateSize): {
  tile: number;
  icon: number;
  title: TextVariant;
  body: TextVariant;
} {
  if (size === "compact") return { tile: 48, icon: 22, title: "headline", body: "footnote" };
  return { tile: 72, icon: 32, title: "title3", body: "body" };
}
