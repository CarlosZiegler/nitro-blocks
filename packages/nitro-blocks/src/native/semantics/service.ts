import type { Confirm, Confirmation } from "../../agent/registry";
import { AccessibilityService } from "./AccessibilityService.nitro";

let service: AccessibilityService | undefined;
let active: (() => void) | undefined;

function accessibilityService() {
  return (service ??= new AccessibilityService());
}

export function announce(message: string) {
  accessibilityService().announce(message);
}

export function isReduceTransparencyEnabled() {
  try {
    return accessibilityService().isReduceTransparencyEnabled();
  } catch {
    return false;
  }
}

export const reduceTransparency = {
  getSnapshot: isReduceTransparencyEnabled,
  subscribe(onChange: () => void): () => void {
    try {
      return accessibilityService().observeReduceTransparency(onChange);
    } catch {
      return () => {};
    }
  },
};

export function isReduceMotionEnabled() {
  try {
    return accessibilityService().isReduceMotionEnabled();
  } catch {
    return false;
  }
}

export const reduceMotion = {
  getSnapshot: isReduceMotionEnabled,
  subscribe(onChange: () => void): () => void {
    try {
      return accessibilityService().observeReduceMotion(onChange);
    } catch {
      return () => {};
    }
  },
};

export const startNativeConfirmation: Confirm = ({
  message,
  approveLabel,
  cancelLabel,
}: Confirmation) => {
  if (active) return { approved: Promise.resolve(false), cancel() {} };
  const native = accessibilityService();
  const cancel = () => {
    if (active !== cancel) return;
    finish(false);
    native.cancelConfirmation();
  };
  let finish: (approved: boolean) => void = () => {};
  const approved = new Promise<boolean>((resolve, reject) => {
    active = cancel;
    finish = (answer) => {
      if (active !== cancel) return;
      active = undefined;
      resolve(answer);
    };
    try {
      native.confirm(message, approveLabel, cancelLabel, finish);
    } catch (error) {
      active = undefined;
      reject(error);
    }
  });
  return { approved, cancel };
};
