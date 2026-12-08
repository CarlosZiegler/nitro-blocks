import type { WindowLayoutSource } from "./store";
import { WindowLayout } from "./WindowLayout.nitro";

/** The process-wide native observer. Created on first use, never per component. */
export function createNativeWindowLayout(): WindowLayoutSource {
  return new WindowLayout();
}
