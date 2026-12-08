import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact } from "../actions/haptics";
import type { NativeSemanticsView } from "../semantics/NativeSemanticsView.nitro";
import { createOverlayController, type OverlayOptions } from "./overlay-controller";

export type { OverlayOptions } from "./overlay-controller";

export function useOverlay(options: OverlayOptions) {
  const latest = useRef(options);
  const [anchor, setAnchor] = useState<NativeSemanticsView | undefined>();
  const settle = useSettleChange();
  const [controller] = useState(() => createOverlayController(
    () => latest.current,
    settle,
    () => impact("light"),
  ));
  const bindAnchor = useCallback((view: NativeSemanticsView | null) => {
    setAnchor(view ?? undefined);
  }, []);

  useLayoutEffect(() => {
    latest.current = options;
  });
  useLayoutEffect(() => controller.mount(), [controller]);

  const localOpen = useValueSnapshot(controller.snapshot);
  return { ...controller, bindAnchor, anchor, visible: options.open ?? localOpen, settle };
}
