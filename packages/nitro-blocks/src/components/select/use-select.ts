import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createSnapshotStore, createValueStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact, selectionChanged } from "../../native/actions/haptics";
import type { NativeSelect } from "./NativeSelect.nitro";
import { canSelect, type SelectActions } from "./primitive";
import type { SelectProps } from "./select";

export function useSelect(props: SelectProps) {
  const settleChange = useSettleChange();
  const latest = useRef(props);
  const session = useRef<{ selecting: boolean } | null>(null);
  const picker = useRef<NativeSelect | null>(null);
  const bindPicker = useCallback((view: NativeSelect | null) => {
    picker.current = view;
  }, []);
  const [openStore] = useState(() => createSnapshotStore(false));
  const [value] = useState(() => createValueStore(() => latest.current, null));
  useLayoutEffect(() => {
    latest.current = props;
  });
  useLayoutEffect(() => () => { session.current = null; }, []);
  const api = useMemo<SelectActions>(
    () => ({
      open(source = "api") {
        if (latest.current.disabled) return "disabled";
        if (!picker.current) return "unavailable";
        if (session.current) return "accepted";
        session.current = { selecting: false };
        if (source === "user") impact("light");
        openStore.set(true);
        return "accepted";
      },
      close() {
        if (!picker.current) return "unavailable";
        session.current = null;
        openStore.set(false);
        return "accepted";
      },
      async select(key, source = "api") {
        const current = latest.current;
        const active = session.current;
        const status = canSelect(
          { open: !!active, disabled: !!current.disabled, value: value.get() },
          current.items.find((item) => item.key === key),
        );
        if (status !== "accepted") return status;
        if (!active || active.selecting) return "unavailable";
        active.selecting = true;
        const previous = value.get();
        let result;
        try {
          const change = value.change(key, source);
          // Keep the accepted local value and the dismissed session in the same render.
          result = change === "requested" ? await settleChange(change, key, value.get) : change;
        } finally {
          active.selecting = false;
        }
        if (session.current === active) {
          if (result === "accepted") {
            if (source === "user" && previous !== key) selectionChanged();
            api.close(source);
          }
          else picker.current?.resetSelection();
        }
        return result;
      },
    }),
    [value, openStore, settleChange],
  );
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  const open = useValueSnapshot(openStore);
  const localValue = useValueSnapshot(value.snapshot);
  const selected = props.value === undefined ? localValue : props.value;
  const state = { open, disabled: !!props.disabled, value: selected };
  const displayValue =
    props.items.find((item) => item.key === selected)?.label ?? props.placeholder;
  return { api, state, bindPicker, displayValue };
}
