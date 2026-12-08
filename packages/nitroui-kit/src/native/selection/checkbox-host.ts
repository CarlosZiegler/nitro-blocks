import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeCheckbox } from "./NativeCheckbox.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  hint?: string;
  disabled: boolean;
  activeColor?: ColorValue;
  inactiveColor?: ColorValue;
  symbolSize: number;
  mixedLabel?: string;
  onChange: () => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitCheckbox: { view: NativeCheckbox; props: HostProps };
  }
}

export const CheckboxHost = registerView("KitCheckbox", () => new NativeCheckbox(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  hint: (view, value) => {
    view.hint = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  activeColor: (view, value) => {
    view.activeColor = value === undefined ? undefined : processColor(value);
  },
  inactiveColor: (view, value) => {
    view.inactiveColor = value === undefined ? undefined : processColor(value);
  },
  symbolSize: (view, value) => {
    view.symbolSize = value;
  },
  mixedLabel: (view, value) => {
    view.mixedLabel = value ?? "";
  },
  onChange: (view, value) => {
    view.onChange = value;
  },
});
