import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSelect";

export interface SelectChoice {
  key: string;
  label: string;
  disabled: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeSelect" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSelect" } })
export declare class NativeSelect extends View {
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
  selection: string | undefined;
  choices: SelectChoice[];
  doneLabel: string;
  cancelLabel: string;
  dark: boolean;
  animatePresentation: boolean;
  onOpen: (() => void) | undefined;
  onClose: (() => void) | undefined;
  onSelect: ((key: string) => void) | undefined;
  resetSelection(): void;
}
