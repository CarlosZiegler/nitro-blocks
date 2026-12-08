import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeDatePicker } from "./NativeDatePicker.nitro";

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
  draftDate?: string;
  minimum?: string;
  maximum?: string;
  confirmLabel: string;
  cancelLabel: string;
  dark: boolean;
  animatePresentation: boolean;
  onOpen(): void;
  onCancel(): void;
  onDate(date: string): void;
  onConfirm(date: string): void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitDatePicker: { view: NativeDatePicker; props: HostProps };
  }
}

export const DatePickerHost = registerView("KitDatePicker", () => new NativeDatePicker(), {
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
  draftDate: (view, value) => {
    view.draftDate = value;
  },
  minimum: (view, value) => {
    view.minimum = value;
  },
  maximum: (view, value) => {
    view.maximum = value;
  },
  confirmLabel: (view, value) => {
    view.confirmLabel = value;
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
  onCancel: (view, value) => {
    view.onCancel = value;
  },
  onDate: (view, value) => {
    view.onDate = value;
  },
  onConfirm: (view, value) => {
    view.onConfirm = value;
  },
});
