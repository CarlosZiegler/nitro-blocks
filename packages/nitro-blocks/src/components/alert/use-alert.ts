import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createValue, useStableCallback, type ActionDetails, type ActionSource, type ChangeStatus, type Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { impact } from "../../native/actions/haptics";
import {
  closeAlert,
  readAlertOpen,
  shouldImpactOnAlertClose,
  type AlertActions,
  type AlertIntent,
  type AlertState,
} from "./primitive";

export type AlertControl = {
  title: string;
  description?: string;
  intent: AlertIntent;
  live: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onClose?: (details: ActionDetails) => void;
  api?: Controller<AlertActions>;
  agentId?: string;
};

export function useAlertControl({
  title,
  description,
  intent,
  live,
  open,
  defaultOpen = true,
  onClose,
  api,
  agentId,
}: AlertControl) {
  const [value] = useState(() => createValue(() => ({ defaultValue: defaultOpen }), true));
  const [uncontrolledOpen, setUncontrolledOpen] = useState(() => value.get());
  const latest = useRef({ open, onClose, intent, live });
  // Publish committed props before the settlement effect reads them.
  useLayoutEffect(() => {
    latest.current = { open, onClose, intent, live };
  });
  const settleChange = useSettleChange();

  const read = useCallback(() => readAlertOpen(latest.current.open, value.get()), [value]);
  const hasCloseHandler = useCallback(() => latest.current.onClose !== undefined, []);

  const dismiss = useStableCallback((source: ActionSource = "api") => {
    const current = latest.current;
    if (source === "agent" && current.onClose === undefined) return "unavailable";
    return closeAlert({
      open: read(),
      controlled: current.open !== undefined,
      source,
      onClose: current.onClose,
      commit() {
        value.change(false, source);
        setUncontrolledOpen(value.get());
      },
    });
  });

  const activateClose = useStableCallback((fromTouch: boolean) => {
    const status = dismiss("user");
    const giveFeedback = (settled: ChangeStatus) => {
      if (shouldImpactOnAlertClose(fromTouch, settled)) impact("light");
    };
    if (fromTouch && status === "requested") void settleChange(status, false, read).then(giveFeedback);
    else giveFeedback(status);
  });

  const controller = useMemo<AlertActions>(
    () => ({
      dismiss,
      getState: () => ({
        open: read(),
        live: latest.current.live,
        intent: latest.current.intent,
      }),
    }),
    [dismiss, read],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const resolved = readAlertOpen(open, uncontrolledOpen);
  const state: AlertState = { open: resolved, live, intent };
  return {
    open: resolved,
    state,
    dismiss,
    hasCloseHandler,
    activateClose,
    settleChange,
    read,
    title,
    description,
    agentId,
  };
}
