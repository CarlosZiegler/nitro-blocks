import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeFintechKey";

@iOS({ language: "swift", implementation: { className: "HybridNativeFintechKey" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeFintechKey" } })
export declare class NativeFintechKey extends View {
  public constructor();
  label: string;
  glyph: string;
  disabled: boolean;
  repeats: boolean;
  reducedMotion: boolean;
  foreground: number;
  background: number;
  pressedScale: number;
  pressIn: number;
  release: number;
  onKey: ((repeated: boolean, fromTouch: boolean) => void) | undefined;
}
