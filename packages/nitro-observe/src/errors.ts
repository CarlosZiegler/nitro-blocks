import type { NitroObserve } from "./NitroObserve.nitro";

interface ErrorParts {
  name: string;
  message: string;
  stack: string;
}

interface PromiseRejectionTracker {
  enablePromiseRejectionTracker?: (options: {
    allRejections: boolean;
    onUnhandled: (id: number, error: unknown) => void;
    onHandled: (id: number) => void;
  }) => void;
}

const recorded = new WeakSet<object>();

function parts(error: unknown): ErrorParts {
  if (error instanceof Error) {
    return { name: error.name || "Error", message: error.message, stack: error.stack ?? "" };
  }
  // Thrown non-errors carry no stack; only their type is kept, never their value.
  return { name: typeof error === "object" && error !== null ? "NonErrorObject" : `Non${typeof error}`, message: "", stack: "" };
}

/**
 * Records an error as a `crash` event: `js_fatal` when `fatal`, `js_error` otherwise. The message is
 * scrubbed on the device (e-mails, URLs' query strings, UUIDs, long numbers) and only the stack
 * frames are kept. The same `Error` object is recorded once.
 */
export function captureError(observe: NitroObserve, error: unknown, options: { fatal?: boolean } = {}): void {
  if (typeof error === "object" && error !== null) {
    if (recorded.has(error)) return;
    recorded.add(error);
  }
  const { name, message, stack } = parts(error);
  try {
    observe.recordJsError(name, message, stack, options.fatal === true);
  } catch {
    // Reporting must never turn into a second error.
  }
}

export interface ErrorHandlerOptions {
  /** Record errors thrown by `setTimeout`, `setInterval` and `requestAnimationFrame` callbacks. Default true. */
  timers?: boolean;
  /** Record unhandled promise rejections through Hermes' rejection tracker. Default true. */
  promiseRejections?: boolean;
}

type Callback = (...args: unknown[]) => unknown;
type TimerFunction = (callback: unknown, ...rest: unknown[]) => unknown;

interface ErrorConsole {
  error: (...args: unknown[]) => void;
}

/**
 * Installs the JavaScript error capture and returns a function that removes it.
 *
 * - React render errors that NitroUI reports as uncaught unmount the app: they are recorded as
 *   `js_fatal`. Errors caught by an error boundary are recorded as `js_error`.
 * - Errors thrown by timers and animation frames, and unhandled promise rejections, are recorded as
 *   `js_error` and then rethrown unchanged.
 *
 * NitroUI handles errors thrown inside native callbacks (gestures, presses) itself; record those with
 * `captureError` in a `try`/`catch`. Launch failures are recorded natively by
 * `NitroObserveRuntime.launchFailed(error:)`.
 */
export function installErrorHandler(observe: NitroObserve, options: ErrorHandlerOptions = {}): () => void {
  const scope = globalThis as unknown as Record<string, unknown> & { console: ErrorConsole };
  const restore: (() => void)[] = [];

  const output = scope.console as ErrorConsole | undefined;
  const originalError = output?.error;
  if (output && typeof originalError === "function") {
    output.error = (...args: unknown[]) => {
      const [label, error] = args;
      if (label === "NitroUI Renderer Error:") captureError(observe, error, { fatal: true });
      else if (label === "NitroUI Renderer Caught Error:") captureError(observe, error);
      originalError.apply(output, args);
    };
    restore.push(() => {
      output.error = originalError;
    });
  }

  if (options.timers !== false) {
    for (const name of ["setTimeout", "setInterval", "requestAnimationFrame"]) {
      const original = scope[name];
      if (typeof original !== "function") continue;
      const timer = original as TimerFunction;
      scope[name] = (callback: unknown, ...rest: unknown[]) => {
        if (typeof callback !== "function") return timer(callback, ...rest);
        const wrapped = (...args: unknown[]) => {
          try {
            return (callback as Callback)(...args);
          } catch (error) {
            captureError(observe, error);
            throw error;
          }
        };
        return timer(wrapped, ...rest);
      };
      restore.push(() => {
        scope[name] = original;
      });
    }
  }

  // Hermes has no way to remove its rejection tracker, so removal turns this one off instead.
  let active = true;
  const hermes = scope.HermesInternal as PromiseRejectionTracker | undefined;
  if (options.promiseRejections !== false && typeof hermes?.enablePromiseRejectionTracker === "function") {
    hermes.enablePromiseRejectionTracker({
      allRejections: true,
      onUnhandled: (_id, error) => {
        if (active) captureError(observe, error);
      },
      onHandled: () => {},
    });
  }

  return () => {
    active = false;
    for (const undo of restore.reverse()) undo();
  };
}
