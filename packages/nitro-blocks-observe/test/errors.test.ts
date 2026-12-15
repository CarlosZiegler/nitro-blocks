import { afterEach, describe, expect, test } from "bun:test";
import { captureError, installErrorHandler } from "../src/errors.ts";
import type { NitroObserve } from "../src/NitroObserve.nitro";

interface Recorded {
  name: string;
  message: string;
  stack: string;
  fatal: boolean;
}

function fakeObserve(records: Recorded[]): NitroObserve {
  return {
    recordJsError(name: string, message: string, stack: string, fatal: boolean) {
      records.push({ name, message, stack, fatal });
    },
  } as unknown as NitroObserve;
}

const uninstall: (() => void)[] = [];
afterEach(() => {
  for (const undo of uninstall.splice(0)) undo();
});

describe("captureError", () => {
  test("records an Error once, with its stack", () => {
    const records: Recorded[] = [];
    const error = new TypeError("x is not a function");
    captureError(fakeObserve(records), error, { fatal: true });
    captureError(fakeObserve(records), error);
    expect(records.length).toBe(1);
    expect(records[0]).toMatchObject({ name: "TypeError", message: "x is not a function", fatal: true });
    expect(records[0]!.stack).toContain("TypeError");
  });

  test("thrown values keep only their type", () => {
    const records: Recorded[] = [];
    captureError(fakeObserve(records), "secret value");
    captureError(fakeObserve(records), { password: "x" });
    expect(records.map((record) => [record.name, record.message])).toEqual([
      ["Nonstring", ""],
      ["NonErrorObject", ""],
    ]);
  });

  test("a failing native call never throws", () => {
    const observe = {
      recordJsError() {
        throw new Error("native failure");
      },
    } as unknown as NitroObserve;
    expect(() => captureError(observe, new Error("x"))).not.toThrow();
  });
});

describe("installErrorHandler", () => {
  test("uncaught render errors are fatal, caught ones are not, and console output is unchanged", () => {
    const records: Recorded[] = [];
    const printed: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => printed.push(args);
    try {
      uninstall.push(installErrorHandler(fakeObserve(records), { timers: false, promiseRejections: false }));
      console.error("NitroUI Renderer Error:", new RangeError("render failed"), {});
      console.error("NitroUI Renderer Caught Error:", new Error("boundary"), {});
      console.error("unrelated", new Error("ignored"));
      uninstall.pop()!();
      console.error("NitroUI Renderer Error:", new Error("after uninstall"), {});
    } finally {
      console.error = original;
    }
    expect(records.map((record) => [record.name, record.fatal])).toEqual([
      ["RangeError", true],
      ["Error", false],
    ]);
    expect(printed.length).toBe(4);
  });

  test("timer errors are recorded and rethrown", () => {
    const records: Recorded[] = [];
    const scope = globalThis as unknown as Record<string, unknown>;
    const original = scope.setTimeout;
    let scheduled: (() => unknown) | undefined;
    const fake = (callback: () => unknown) => {
      scheduled = callback;
      return 1;
    };
    scope.setTimeout = fake;
    try {
      const remove = installErrorHandler(fakeObserve(records), { promiseRejections: false });
      setTimeout(() => {
        throw new SyntaxError("in a timer");
      }, 0);
      expect(() => scheduled!()).toThrow("in a timer");
      remove();
      expect(scope.setTimeout).toBe(fake);
    } finally {
      scope.setTimeout = original;
    }
    expect(records).toMatchObject([{ name: "SyntaxError", fatal: false }]);
  });

  test("unhandled rejections go through the Hermes tracker", () => {
    const records: Recorded[] = [];
    const scope = globalThis as unknown as Record<string, unknown>;
    let onUnhandled: ((id: number, error: unknown) => void) | undefined;
    scope.HermesInternal = {
      enablePromiseRejectionTracker(options: { onUnhandled: (id: number, error: unknown) => void }) {
        onUnhandled = options.onUnhandled;
      },
    };
    try {
      const remove = installErrorHandler(fakeObserve(records), { timers: false });
      onUnhandled!(1, new Error("rejected"));
      remove();
      // Hermes keeps calling the tracker it was given; after removal it records nothing.
      onUnhandled!(2, new Error("after removal"));
    } finally {
      delete scope.HermesInternal;
    }
    expect(records).toMatchObject([{ message: "rejected", fatal: false }]);
    expect(records).toHaveLength(1);
  });
});
