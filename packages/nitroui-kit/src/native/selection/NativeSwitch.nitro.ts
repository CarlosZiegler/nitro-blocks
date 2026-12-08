import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSwitch";

@iOS({ language: "swift", implementation: { className: "HybridNativeSwitch" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSwitch" } })
export declare class NativeSwitch extends View {
  public constructor();
  label: string;
  hint: string | undefined;
  disabled: boolean;
  activeColor: number | undefined;
  inactiveColor: number | undefined;
  thumbColor: number | undefined;
  /** False when the theme reduces motion; `setValue` then moves the thumb without sliding. */
  animated: boolean;
  onChange: ((value: boolean) => void) | undefined;
  setValue(value: boolean): void;
}
