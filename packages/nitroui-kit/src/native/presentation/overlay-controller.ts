import type { ActionSource, ChangeStatus } from "../../core";
import { createValueStore } from "../../core/value-store";
import type { SettleChange } from "../../core/use-settle-change";
import type { OverlayChangeDetails, OverlayChangeReason } from "./overlay-backdrop";

export type OverlayOptions = {
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  onOpenChange?(open: boolean, details: OverlayChangeDetails): void;
};

export function withTouchOpenFeedback<Reason extends string = never>(
  open: (source: ActionSource, reason?: Reason) => ChangeStatus,
  read: () => boolean,
  settle: SettleChange,
  onTouchOpen: () => void,
) {
  let pending = false;
  return (source: ActionSource = "api", reason?: Reason): ChangeStatus => {
    if (source !== "user" || read()) return open(source, reason);

    const status = open(source, reason);
    if (status === "accepted" && read()) onTouchOpen();
    if (status === "requested" && !pending) {
      pending = true;
      void settle(status, true, read).then(
        (result) => {
          pending = false;
          if (result === "accepted") onTouchOpen();
        },
        () => {
          // A failed settlement must not latch the guard and silence later touch feedback.
          pending = false;
        },
      );
    }
    return status;
  };
}

export function createOverlayController(
  options: () => OverlayOptions,
  settle: SettleChange,
  onTouchOpen: () => void,
) {
  const value = createValueStore(() => {
    const { open, defaultOpen, onOpenChange } = options();
    return { value: open, defaultValue: defaultOpen, onValueChange: onOpenChange };
  }, false);
  let mounted = false;

  function change(next: boolean, source: ActionSource, reason?: OverlayChangeReason): ChangeStatus {
    if (!mounted) return "unavailable";
    if (next && options().disabled) return "disabled";
    return value.change(next, source, reason);
  }

  return {
    snapshot: value.snapshot,
    read: value.get,
    isMounted: () => mounted,
    mount() {
      mounted = true;
      return () => { mounted = false; };
    },
    open: withTouchOpenFeedback<OverlayChangeReason>(
      (source, reason) => change(true, source, reason), value.get, settle, onTouchOpen,
    ),
    close: (source: ActionSource = "api", reason?: OverlayChangeReason) => change(false, source, reason),
  };
}
