import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeSelect, type SelectChoice } from "./NativeSelect.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  open: boolean;
  disabled: boolean;
  label: string;
  hint?: string;
  displayValue: string;
  textColor?: ColorValue;
  fontSize?: number;
  fontAsset?: string;
  fontWeight?: string;
  onIntrinsicSizeChange(): void;
  selection?: string;
  choices: SelectChoice[];
  doneLabel: string;
  cancelLabel: string;
  dark: boolean;
  animatePresentation: boolean;
  onOpen(): void;
  onClose(): void;
  onSelect(key: string): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSelect: { view: NativeSelect; props: HostProps };
  }
}

export const SelectHost = registerView("KitSelect", () => new NativeSelect(), {
  ...viewPropsSetters,
  open: (view, value) => {
    view.open = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  label: (view, value) => {
    view.label = value;
  },
  hint: (view, value) => {
    view.hint = value;
  },
  displayValue: (view, value) => {
    view.displayValue = value;
  },
  textColor: (view, value) => {
    view.textColor = value === undefined ? undefined : processColor(value);
  },
  onIntrinsicSizeChange: (view, value) => {
    view.onIntrinsicSizeChange = value;
  },
  fontAsset: (view, value) => { view.fontAsset = value; },
  fontWeight: (view, value) => { view.fontWeight = value; },
  fontSize: (view, value) => {
    view.fontSize = value ?? 17;
  },
  selection: (view, value) => {
    view.selection = value;
  },
  choices: (view, value) => {
    view.choices = value;
  },
  doneLabel: (view, value) => {
    view.doneLabel = value;
  },
  cancelLabel: (view, value) => {
    view.cancelLabel = value;
  },
  dark: (view, value) => {
    view.dark = value;
  },
  animatePresentation: (view, value) => {
    view.animatePresentation = value;
  },
  onOpen: (view, value) => {
    view.onOpen = value;
  },
  onClose: (view, value) => {
    view.onClose = value;
  },
  onSelect: (view, value) => {
    view.onSelect = value;
  },
});
