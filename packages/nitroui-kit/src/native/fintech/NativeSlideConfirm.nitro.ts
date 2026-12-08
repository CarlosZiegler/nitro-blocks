import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSlideConfirm";

export interface SlideAppearance {
  label: string;
  hint: string;
  statusLabel: string;
  phase: string;
  revision: number;
  disabled: boolean;
  threshold: number;
  reducedMotion: boolean;
  duration: number;
  damping: number;
  pressedOpacity: number;
  foreground: number;
  track: number;
  fill: number;
  thumb: number;
  thumbForeground: number;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeSlideConfirm" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSlideConfirm" } })
export declare class NativeSlideConfirm extends View {
  public constructor();
  appearance: SlideAppearance | undefined;
  onConfirm: ((fromTouch: boolean) => boolean) | undefined;
}
