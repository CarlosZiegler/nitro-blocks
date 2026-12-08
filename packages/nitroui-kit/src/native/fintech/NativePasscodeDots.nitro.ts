import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativePasscodeDots";

export interface PasscodeDotsContent {
  length: number;
  filled: number;
  errorRevision: number;
  label: string;
  activeColor: number;
  inactiveColor: number;
  errorColor: number;
  invalid: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridNativePasscodeDots" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativePasscodeDots" } })
export declare class NativePasscodeDots extends View {
  public constructor();
  content: PasscodeDotsContent | undefined;
  reducedMotion: boolean;
  duration: number;
  privacy: boolean;
  coverColor: number;
  onDeactivate: (() => void) | undefined;
}
