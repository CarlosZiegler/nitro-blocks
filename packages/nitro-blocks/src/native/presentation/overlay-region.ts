import { createContext, useContext } from "react";

export interface OverlayInsets {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/**
 * Where centered and edge overlays may sit, as insets from each window edge. `FoldSafeOverlays` from `nitro-blocks/foldable` sets it to one side of a
 * separating fold; without it every overlay uses the whole window.
 */
export interface OverlayRegion {
  insets: OverlayInsets;
  /** Width of the region, for overlays that size themselves, e.g. a popover. */
  width: number;
  height: number;
}

export const noOverlayInsets: OverlayInsets = { top: 0, left: 0, bottom: 0, right: 0 };

export const OverlayRegionContext = createContext<OverlayRegion | undefined>(undefined);

export function useOverlayRegion(): OverlayRegion | undefined {
  return useContext(OverlayRegionContext);
}

export function useOverlayInsets(): OverlayInsets {
  return useContext(OverlayRegionContext)?.insets ?? noOverlayInsets;
}
