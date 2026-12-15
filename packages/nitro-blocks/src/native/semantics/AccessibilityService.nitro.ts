import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/AccessibilityService";

@iOS({ language: "swift", implementation: { className: "HybridAccessibilityService" } })
@Android({ language: "kotlin", implementation: { className: "HybridAccessibilityService" } })
export declare class AccessibilityService extends HybridObject {
  public constructor();
  cancelConfirmation(): void;
  announce(message: string): void;
  isReduceTransparencyEnabled(): boolean;
  observeReduceTransparency(onChange: () => void): () => void;
  /**
   * The system asks for less motion: Reduce Motion on iOS, animations removed (animator duration
   * scale zero) on Android.
   */
  isReduceMotionEnabled(): boolean;
  observeReduceMotion(onChange: () => void): () => void;
  confirm(
    message: string,
    approveLabel: string,
    cancelLabel: string,
    onResult: (approved: boolean) => void,
  ): void;
}
