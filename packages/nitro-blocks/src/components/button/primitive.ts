import { action, noArgs, type Confirmation } from "../../agent/registry";
import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";

export type ButtonState = { disabled: boolean; busy: boolean };
export type ButtonActions = { press(source?: ActionSource): ActionStatus };
/**
 * A handler that returns a promise keeps the button busy until the promise settles.
 * The button only waits. A failure stays with the handler, which shows or reports it.
 */
export type PressHandler = (details: ActionDetails) => void | PromiseLike<unknown>;

export const buttonPrimitive = definePrimitive<ButtonState, ButtonActions>()({
  parts: ["root", "leading", "label", "trailing", "busyIndicator"],
});

/** Destructive variants still register with the agent, but require a prompt to expose press. */
export function buttonAgentActions(
  variant: string | undefined,
  controller: ButtonActions,
  confirm?: Confirmation,
) {
  if ((variant === "danger" || variant === "danger-soft") && confirm === undefined) return undefined;
  return { press: action(noArgs, (_, source) => controller.press(source), confirm) };
}

export function pressButton(
  state: ButtonState,
  source: ActionSource,
  onPress: (details: ActionDetails) => void,
) {
  return activate(state.disabled || state.busy, source, onPress);
}

function isThenable(input: unknown): input is PromiseLike<unknown> {
  return (
    (typeof input === "object" || typeof input === "function") &&
    input !== null &&
    "then" in input &&
    typeof input.then === "function"
  );
}

/**
 * One press at a time. While an accepted press is still working, every further press is refused
 * at once, before the owner has rendered the busy state.
 */
export function createPressGate(changed: (pending: boolean) => void) {
  let dispatching = false;
  let pending = false;
  return {
    get pending() {
      return pending;
    },
    press(
      state: ButtonState,
      source: ActionSource,
      onPress: PressHandler,
      accepted?: (source: ActionSource) => void,
    ): ActionStatus {
      const status = activate(state.disabled || state.busy || dispatching || pending, source, (details) => {
        dispatching = true;
        try {
          const work = onPress(details);
          if (!isThenable(work)) return;
          const wait = Promise.resolve(work);
          if (details.defaultPrevented) {
            void wait.catch(() => {});
            return;
          }
          pending = true;
          changed(true);
          // Both outcomes end the wait, so a failure never surfaces again as an unhandled rejection.
          const done = () => {
            pending = false;
            changed(false);
          };
          void wait.then(done, done);
        } finally {
          dispatching = false;
        }
      });
      if (status === "accepted") accepted?.(source);
      return status;
    },
  };
}
