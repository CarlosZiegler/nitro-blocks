import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeRadioGroup, type RadioChoice } from "./NativeRadioGroup.nitro";

type RadioGroupHostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  hint?: string;
  disabled: boolean;
  horizontal: boolean;
  options: RadioChoice[];
  onSelect: (key: string) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitRadioGroup: { view: NativeRadioGroup; props: RadioGroupHostProps };
  }
}

export const RadioGroupHost = registerView("KitRadioGroup", () => new NativeRadioGroup(), {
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
  horizontal: (view, value) => {
    view.horizontal = value;
  },
  options: (view, value) => {
    view.options = value;
  },
  onSelect: (view, value) => {
    view.onSelect = value;
  },
});
