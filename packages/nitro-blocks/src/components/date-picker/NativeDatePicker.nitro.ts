import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeDatePicker";

@iOS({ language: "swift", implementation: { className: "HybridNativeDatePicker" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeDatePicker" } })
export declare class NativeDatePicker extends View {
  public constructor();
  open: boolean;
  disabled: boolean;
  label: string;
  hint: string | undefined;
  displayValue: string;
  textColor: number | undefined;
  fontSize: number;
  fontAsset: string | undefined;
  fontWeight: string | undefined;
  onIntrinsicSizeChange: (() => void) | undefined;
  draftDate: string | undefined;
  minimum: string | undefined;
  maximum: string | undefined;
  confirmLabel: string;
  cancelLabel: string;
  dark: boolean;
  animatePresentation: boolean;
  onOpen: (() => void) | undefined;
  onCancel: (() => void) | undefined;
  onDate: ((date: string) => void) | undefined;
  onConfirm: ((date: string) => void) | undefined;
}
