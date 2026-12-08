import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeSwitch } from "./NativeSwitch.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  hint?: string;
  disabled: boolean;
  activeColor?: ColorValue;
  inactiveColor?: ColorValue;
  thumbColor?: ColorValue;
  animated?: boolean;
  onChange: (value: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSwitch: { view: NativeSwitch; props: HostProps };
  }
}

export const SwitchHost = registerView("KitSwitch", () => new NativeSwitch(), {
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
  thumbColor: (view, value) => {
    view.thumbColor = value === undefined ? undefined : processColor(value);
  },
  animated: (view, value) => {
    view.animated = value ?? true;
  },
  onChange: (view, value) => {
    view.onChange = value;
  },
});
