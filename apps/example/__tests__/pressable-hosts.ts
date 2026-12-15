import { expect, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import "nitro-blocks/pressable-feedback";
import { NativePressable } from "../../../packages/nitro-blocks/src/native/actions/NativePressable.nitro";

/**
 * Records every native pressable the kit mounts, so a test can read its props and call the
 * callbacks the native touch tracker calls. Restore the factory in `finally`.
 */
export function capturePressables() {
  const hosts: NativePressable[] = [];
  registerView("KitPressable", () => {
    const native = new NativePressable();
    hosts.push(native);
    return native;
  });
  return {
    hosts,
    last() {
      const host = hosts.at(-1);
      if (!host) throw new Error("No native pressable was mounted.");
      return host;
    },
    restore() {
      registerView("KitPressable", () => new NativePressable());
    },
  };
}

/**
 * Waits for press feedback (scale or opacity) to reach `expected`. iOS sets the layer's model value
 * at once; Android's animator moves the view frame by frame, so the value lands a few frames later.
 */
export async function feedbackSettles(read: () => number, expected: number) {
  await waitFor(() => expect(read()).toBeCloseTo(expected));
}
