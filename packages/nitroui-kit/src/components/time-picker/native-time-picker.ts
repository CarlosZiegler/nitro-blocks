import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { View } from "nitro-ui-renderer/hybrids";
import { NativeTimePicker } from "./NativeTimePicker.nitro";

type Fields = Omit<
  { -readonly [K in keyof NativeTimePicker as NativeTimePicker[K] extends (...args: never[]) => unknown ? never : K]: NativeTimePicker[K] },
  keyof View
>;

/** Props of the native time control; see `NativeTimePicker`. Colors are processed. */
export type TimePickerHostProps = Omit<SharedViewProps, "children"> & Fields;

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitTimePicker: { view: NativeTimePicker; props: TimePickerHostProps };
  }
}

const keys = [
  "variant", "open", "disabled", "label", "hint", "displayValue", "textColor", "tintColor",
  "fontSize", "fontAsset", "fontWeight",
  "onIntrinsicSizeChange", "time", "minimum", "maximum", "minuteInterval", "seconds", "hourCycle",
  "locale", "inputMode", "confirmLabel", "cancelLabel", "hourLabel", "minuteLabel", "secondLabel",
  "dark", "animatePresentation", "onOpen", "onCancel", "onTime", "onConfirm",
] as const satisfies readonly (keyof Fields)[];

type Covered<Missing extends never> = Missing;
/** Every field of the spec has a setter: a missing key fails to compile here. */
export type TimePickerHostCoverage = Covered<Exclude<keyof Fields, (typeof keys)[number]>>;

const setters = {} as Record<(typeof keys)[number], (view: NativeTimePicker, value: unknown) => void>;
for (const key of keys) {
  setters[key] = (view, value) => {
    (view as unknown as Record<string, unknown>)[key] = value;
  };
}

export const TimePickerHost = registerView("KitTimePicker", () => new NativeTimePicker(), {
  ...viewPropsSetters,
  ...setters,
});
