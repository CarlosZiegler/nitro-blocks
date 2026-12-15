import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeMenu";

export interface MenuNode {
  parent: number;
  kind: string;
  label: string;
  id: string;
  icon: string | undefined;
  disabled: boolean;
  destructive: boolean;
  selected: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeMenu" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeMenu" } })
export declare class NativeMenu extends View {
  public constructor();
  label: string;
  name: string;
  cancelLabel: string;
  contextTrigger: boolean;
  disabled: boolean;
  dark: boolean;
  textColor: number | undefined;
  fontSize: number;
  fontAsset: string | undefined;
  fontWeight: string | undefined;
  onIntrinsicSizeChange: (() => void) | undefined;
  nodes: MenuNode[];
  animatePresentation: boolean;
  onShow: (() => void) | undefined;
  onDismiss: (() => void) | undefined;
  onPressItem: ((id: string) => void) | undefined;
  showMenu(): boolean;
  hideMenu(): void;
}
