import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeColorWell } from "./NativeColorWell.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  title?: string;
  hint?: string;
  disabled: boolean;
  supportsAlpha: boolean;
  onChange: (hex: string) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitColorWell: { view: NativeColorWell; props: HostProps };
  }
}

export const ColorWellHost = registerView("KitColorWell", () => new NativeColorWell(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  title: (view, value) => {
    view.title = value;
  },
  hint: (view, value) => {
    view.hint = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  supportsAlpha: (view, value) => {
    view.supportsAlpha = value;
  },
  onChange: (view, value) => {
    view.onChange = value;
  },
});
