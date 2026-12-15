import { action, noArgs, REDACTED, type AgentAction, type AgentControl } from "../../agent/registry";
import type { ToastActions, ToastRecord } from "./primitive";

export function isToastPressArgs(input: unknown): input is { actionId: string } {
  return (
    typeof input === "object" &&
    input !== null &&
    !Array.isArray(input) &&
    typeof (input as Record<string, unknown>).actionId === "string" &&
    ((input as Record<string, unknown>).actionId as string).length > 0
  );
}

function isCurrentToastRevision(toaster: Pick<ToastActions, "getItems">, toast: Pick<ToastRecord, "id" | "revision">): boolean {
  const current = toaster.getItems().find((item) => item.id === toast.id);
  return current !== undefined && current.revision === toast.revision;
}

export function createToastAgentActions(
  toaster: ToastActions,
  toast: Pick<ToastRecord, "id" | "revision" | "action">,
): { dismiss: AgentAction; press?: AgentAction } {
  const dismiss = action(noArgs, (_, source) =>
    isCurrentToastRevision(toaster, toast) ? toaster.dismiss(toast.id, source) : "unavailable",
  );
  const toastAction = toast.action;
  if (!toastAction || toastAction.disabled) {
    return { dismiss };
  }
  const confirm =
    toastAction.confirm !== undefined
      ? {
          message: toastAction.confirm.message,
          approveLabel: toastAction.confirm.approveLabel,
          cancelLabel: toastAction.confirm.cancelLabel,
        }
      : undefined;
  const press = action(
    isToastPressArgs,
    ({ actionId }, source) =>
      isCurrentToastRevision(toaster, toast)
        ? toaster.pressAction(toast.id, actionId, source)
        : "unavailable",
    confirm,
  );
  return { dismiss, press };
}

export function buildToastAgentControl({
  toaster,
  toast,
  secretScope,
  actions,
}: {
  toaster: ToastActions;
  toast: ToastRecord;
  secretScope: boolean;
  actions?: { dismiss: AgentAction; press?: AgentAction };
}): AgentControl {
  const isSecret = Boolean(toast.secret || secretScope);
  const enabledAction = toast.action && !toast.action.disabled ? toast.action : undefined;
  const resolvedActions = actions ?? createToastAgentActions(toaster, toast);
  return {
    component: "Toast",
    role: "status",
    name: isSecret ? REDACTED : toast.message,
    value: toast.variant,
    secret: isSecret,
    text: isSecret
      ? undefined
      : enabledAction
        ? `${toast.message} — ${enabledAction.label}`
        : toast.message,
    options:
      !isSecret && enabledAction
        ? [{ key: enabledAction.id, name: enabledAction.label }]
        : undefined,
    actions: resolvedActions.press
      ? { dismiss: resolvedActions.dismiss, press: resolvedActions.press }
      : { dismiss: resolvedActions.dismiss },
  };
}
