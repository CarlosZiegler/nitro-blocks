import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createSnapshotStore, createValueStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact } from "../../native/actions/haptics";
import type { NativeDatePicker } from "./NativeDatePicker.nitro";
import { clampCivilDate, dateInBounds, formatCivilDate, isCivilDate, localCivilDate, type DatePickerActions, type CivilDate } from "./primitive";
import type { DatePickerProps } from "./date-picker";

export function useDatePicker(props: DatePickerProps) {
  const settleChange = useSettleChange();
  const current = useRef(props);
  const picker = useRef<NativeDatePicker | null>(null);
  const bindPicker = useCallback((view: NativeDatePicker | null) => {
    picker.current = view;
  }, []);
  const session = useRef<{ draft: CivilDate; confirming: boolean } | null>(null);
  const [draftStore] = useState(() => createSnapshotStore<CivilDate | null>(null));
  const [value] = useState(() => createValueStore(() => current.current, null));
  useLayoutEffect(() => {
    current.current = props;
  });
  useLayoutEffect(() => () => { session.current = null; }, []);
  const api = useMemo<DatePickerActions>(
    () => ({
      open(source = "api") {
        if (current.current.disabled) return "disabled";
        if (!picker.current) return "unavailable";
        if (session.current) return "accepted";
        const initial = clampCivilDate(value.get() ?? localCivilDate(new Date()), current.current);
        session.current = { draft: initial, confirming: false };
        if (source === "user") impact("light");
        draftStore.set(initial);
        return "accepted";
      },
      // The draft tracks the wheels as the user spins them, independently of min/max.
      // Bounds are only enforced on confirm so year and month changes feel independent.
      setDate(date) {
        if (current.current.disabled) return "disabled";
        if (!session.current || session.current.confirming) return "unavailable";
        if (!isCivilDate(date)) return "refused";
        session.current.draft = date;
        draftStore.set(date);
        return "accepted";
      },
      async confirm(source = "api") {
        if (current.current.disabled) return "disabled";
        const active = session.current;
        if (!active || active.confirming) return "unavailable";
        if (!dateInBounds(active.draft, current.current)) return "refused";
        active.confirming = true;
        let status;
        try {
          const change = value.change(active.draft, source);
          // Keep the accepted local value and the dismissed session in the same render.
          status = change === "requested" ? await settleChange(change, active.draft, value.get) : change;
        } finally {
          active.confirming = false;
        }
        if (session.current === active) {
          if (status === "accepted") session.current = null;
          else
            active.draft = clampCivilDate(
              value.get() ?? localCivilDate(new Date()),
              current.current,
            );
          draftStore.set(status === "accepted" ? null : active.draft);
        }
        return status;
      },
      cancel() {
        if (!picker.current) return "unavailable";
        session.current = null;
        draftStore.set(null);
        return "accepted";
      },
    }),
    [value, draftStore, settleChange],
  );
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  const draft = useValueSnapshot(draftStore);
  const localValue = useValueSnapshot(value.snapshot);
  const selected = props.value === undefined ? localValue : props.value;
  const state = {
    value: selected,
    open: draft !== null,
    disabled: !!props.disabled,
    draft,
  };
  const displayValue = selected ? formatCivilDate(selected, props.locale) : props.placeholder;
  return { api, state, bindPicker, displayValue };
}
