import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeDrawerPanel";

/** The panel of a `NativeDrawer`: a plain container the host recognizes and slides. */
@iOS({ language: "swift", implementation: { className: "HybridNativeDrawerPanel" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeDrawerPanel" } })
export declare class NativeDrawerPanel extends View {
  public constructor();
}
