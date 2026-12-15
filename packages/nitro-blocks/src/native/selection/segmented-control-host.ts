import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeSegmentedControl, type NativeSegment } from "./NativeSegmentedControl.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  disabled: boolean;
  segments: NativeSegment[];
  textColor: number;
  selectedColor: number;
  fontSize: number;
  fontAsset?: string;
  fontWeight?: string;
  onSelect: (key: string) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSegmentedControl: { view: NativeSegmentedControl; props: HostProps };
  }
}

export const SegmentedControlHost = registerView(
  "KitSegmentedControl",
  () => new NativeSegmentedControl(),
  {
    ...viewPropsSetters,
    label: (view, value) => {
      view.label = value;
    },
    disabled: (view, value) => {
      view.disabled = value;
    },
    segments: (view, value) => {
      view.segments = value;
    },
    textColor: (view, value) => {
      view.textColor = value;
    },
    selectedColor: (view, value) => {
      view.selectedColor = value;
    },
    fontAsset: (view, value) => { view.fontAsset = value; },
    fontWeight: (view, value) => { view.fontWeight = value; },
    fontSize: (view, value) => {
      view.fontSize = value;
    },
    onSelect: (view, value) => {
      view.onSelect = value;
    },
  },
);
