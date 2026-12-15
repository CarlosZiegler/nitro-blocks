import { definePrimitive } from "../../core";

export type SeparatorOrientation = "horizontal" | "vertical";
/** `thin` is one device pixel, like UIKit's separators. `thick` is one point. */
export type SeparatorVariant = "thin" | "thick";
/** Points kept clear at the start and end of the line, e.g. to align with row text. */
export type SeparatorInset = number | { start?: number; end?: number };

export type SeparatorState = {
  orientation: SeparatorOrientation;
  /** The drawn thickness in points, already resolved from the variant and the screen scale. */
  thickness: number;
  insetStart: number;
  insetEnd: number;
};
export type SeparatorActions = Record<string, never>;

export const separatorPrimitive = definePrimitive<SeparatorState, SeparatorActions>()({
  parts: ["root"],
});

export function resolveInset(inset: SeparatorInset | undefined) {
  if (inset === undefined) return { insetStart: 0, insetEnd: 0 };
  if (typeof inset === "number") return { insetStart: inset, insetEnd: inset };
  return { insetStart: inset.start ?? 0, insetEnd: inset.end ?? 0 };
}

/**
 * Layout rounds to whole points, so the line keeps a one-point box and scales it down to its
 * thickness, then shifts it to the box's leading pixel so it stays crisp on 2x and 3x screens.
 */
export function separatorGeometry({ orientation, thickness, insetStart, insetEnd }: SeparatorState) {
  const scale = Math.min(Math.max(thickness, 0), 1);
  const shift = -(1 - scale) / 2;
  if (orientation === "vertical") {
    return {
      layout: { width: 1, alignSelf: "stretch", marginTop: insetStart, marginBottom: insetEnd },
      transform: { scaleX: scale, translateX: shift },
    } as const;
  }
  return {
    layout: { height: 1, alignSelf: "stretch", marginLeft: insetStart, marginRight: insetEnd },
    transform: { scaleY: scale, translateY: shift },
  } as const;
}
