import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  action,
  noArgs,
  REDACTED,
  useAgentControl,
  useAgentSecret,
  type AgentAction,
  type Confirmation,
} from "../../agent";
import { useStableCallback, type ActionDetails, type Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact, selectionChanged } from "../../native/actions/haptics";
import {
  createListRowSelection,
  listRowAgentCanPress,
  listRowRole,
  pressListRow,
  type ListRowActions,
  type ListRowVariant,
} from "./primitive";

export type ListRowControl = {
  /** Stable record identity. A recycled row that binds another record gets a new agent ref. */
  itemKey: string;
  /** The accessible and agent name. */
  label: string;
  detail?: string;
  variant: ListRowVariant;
  disabled: boolean;
  selected?: boolean;
  defaultSelected?: boolean;
  api?: Controller<ListRowActions>;
  confirm?: Confirmation;
  onPress?(details: ActionDetails): void;
  onSelect?(details: ActionDetails): void;
};

/**
 * The row's controller: press for action rows, select for choice rows. Touch, VoiceOver, the
 * agent and `api` share it. An uncontrolled choice keeps its own selection.
 */
export function useListRowControl(control: ListRowControl) {
  const secret = useAgentSecret();
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  const createSelection = () => createListRowSelection(() => latest.current, control.defaultSelected ?? false);
  const [record, setRecord] = useState(() => ({ key: control.itemKey, value: createSelection() }));
  if (record.key !== control.itemKey) {
    setRecord({ key: control.itemKey, value: createSelection() });
  }
  const { value } = record;
  const settle = useSettleChange();
  const { variant, onPress, onSelect, selected: selectedProp } = control;
  const localValue = useValueSnapshot(value.snapshot);
  const selected = variant === "choice" ? (selectedProp ?? localValue) : Boolean(selectedProp);

  // Set only while a physical touch activates the row: VoiceOver, Switch Control, the agent and
  // `api` stay silent, like Button.
  const touching = useRef(false);
  const controller = useMemo<ListRowActions>(
    () => ({
      press: (source = "api") => {
        const status = pressListRow(latest.current, source, latest.current.onPress);
        if (status === "accepted" && touching.current) impact("light");
        return status;
      },
      select: (source = "api") => {
        const current = latest.current;
        if (current.variant !== "choice") return "unavailable";
        if (current.disabled) return "disabled";
        // A read-only choice or an action row cannot change its own selection.
        if (!current.onSelect && (current.selected !== undefined || current.onPress)) return "unavailable";
        if (value.get()) return "accepted";
        const status = value.change(true, source);
        if (touching.current && (status === "accepted" || status === "requested")) {
          selectionChanged();
        }
        return status;
      },
    }),
    [value],
  );
  useLayoutEffect(() => control.api?.attach(controller), [control.api, controller]);

  const canSelect = variant === "choice" && Boolean(onSelect || (selectedProp === undefined && !onPress));
  const canPress = variant !== "choice" && Boolean(onPress);
  const message = control.confirm?.message;
  const approveLabel = control.confirm?.approveLabel;
  const cancelLabel = control.confirm?.cancelLabel;
  const press = useMemo(
    () =>
      action(
        noArgs,
        (_, source) => controller.press(source),
        message !== undefined && approveLabel !== undefined && cancelLabel !== undefined
          ? { message, approveLabel, cancelLabel }
          : undefined,
      ),
    [controller, message, approveLabel, cancelLabel],
  );
  const select = useMemo(
    () => action(noArgs, (_, source) => settle(controller.select(source), true, value.get)),
    [controller, settle, value],
  );
  let actions: Record<string, AgentAction> | undefined;
  if (canSelect) actions = { select };
  else if (listRowAgentCanPress(variant, canPress, press.confirm !== undefined)) actions = { press };

  const role = listRowRole(variant, canPress);
  useAgentControl(control.itemKey, {
    component: "ListRow",
    role,
    name: secret ? REDACTED : control.label,
    value: secret ? REDACTED : (control.detail ?? null),
    get state() {
      const current = latest.current;
      return {
        disabled: current.disabled,
        selected: current.variant === "choice" ? value.get() : Boolean(current.selected),
      };
    },
    actions,
  });

  const activate = useStableCallback((fromTouch: boolean) => {
    touching.current = fromTouch;
    try {
      if (latest.current.variant === "choice") controller.select("user");
      else controller.press("user");
    } finally {
      touching.current = false;
    }
  });
  return {
    secret,
    selected,
    role,
    interactive: canSelect || canPress,
    /** The row's activation; `fromTouch` is false for VoiceOver and other assistive activation. */
    onActivateWithOrigin: canSelect || canPress ? activate : undefined,
  };
}
