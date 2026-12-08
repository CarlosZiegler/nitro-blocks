import type { ActionSource, ValueOptions } from "../../core";
import { createValueStore } from "../../core/value-store";
import type { SettleChange } from "../../core/use-settle-change";
import { withTouchOpenFeedback } from "../../native/presentation/overlay-controller";
import type { SheetActions } from "./primitive";

type Options = Omit<ValueOptions<boolean>, "onValueCommit"> & {
  route: { open(): void; close(): void };
};

export function createSheetController(
  options: () => Options,
  refresh: () => void,
  settle: SettleChange,
  onTouchOpen: () => void,
) {
  const value = createValueStore(() => ({ ...options(), disabled: false }), false);
  let mounted = false;
  let showing = false;

  function change(next: boolean, source: ActionSource) {
    if (!mounted) return "unavailable";
    if (next && options().disabled) return "disabled";
    const result = value.change(next, source);
    refresh();
    return result;
  }

  const api: SheetActions = {
    open: withTouchOpenFeedback((source) => change(true, source), value.get, settle, onTouchOpen),
    close: (source = "api") => change(false, source),
  };

  return {
    api,
    snapshot: value.snapshot,
    read: value.get,
    mount() {
      mounted = true;
      return () => {
        mounted = false;
        showing = false;
      };
    },
    sync(open: boolean) {
      if (!mounted || showing === open) return;
      showing = open;
      const route = options().route;
      if (open) route.open();
      else route.close();
    },
    nativeDismiss() {
      if (!mounted || !showing) return;
      showing = false;
      change(false, "user");
    },
  };
}
