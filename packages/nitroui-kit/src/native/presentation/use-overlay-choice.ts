import { useRef } from "react";
import { useStableCallback, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";
import type { SettleChange } from "../../core/use-settle-change";
import type { OverlayChangeReason } from "./overlay-backdrop";

type Visibility = {
  close(source: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
  read(): boolean;
  settle: SettleChange;
};

/** Block another dispatch while an action is running or its controlled close is pending. */
export function useOverlayChoice(
  dispatch: (id: string, source: ActionSource) => ActionStatus,
  { close, read, settle }: Visibility,
) {
  const pressing = useRef(false);
  return useStableCallback((id: string, source: ActionSource = "api"): ActionStatus => {
    if (pressing.current) return "unavailable";
    pressing.current = true;
    let pending = false;
    try {
      const result = dispatch(id, source);
      if (result === "accepted") pending = close(source, "action") === "requested";
      return result;
    } finally {
      if (!pending) pressing.current = false;
      else void settle("requested", false, read).finally(() => { pressing.current = false; });
    }
  });
}
