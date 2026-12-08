import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeTimePicker";

/**
 * The system time control. Times are `HH:mm:ss` on a 24-hour clock with no time zone.
 *
 * | variant | iOS | Android |
 * | --- | --- | --- |
 * | `field` | A field button that presents `UIDatePicker` wheels in a card. | A field button that presents the Material 3 time picker (dial and keyboard input). |
 * | `compact` | The system compact `UIDatePicker`. | A compact button that presents the Material 3 time picker itself. |
 * | `wheels` | Embedded `UIDatePicker` wheels. | Embedded wheels (`NumberPicker`). |
 * | `inline` | Embedded `UIDatePicker` in the inline style. | The embedded Material clock dial. |
 *
 * With `seconds`, both platforms show three wheels (hour, minute, second), because neither system
 * time control edits seconds; `field` presents those wheels and `compact` embeds them on iOS.
 *
 * Only `field` has a JavaScript-owned draft (`open`, `onOpen`, `onConfirm`, `onCancel`). The other
 * variants report every committed change through `onTime`; Android's `compact` presents and
 * dismisses its Material picker by itself and calls `onTime` on confirmation.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeTimePicker" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeTimePicker" } })
export declare class NativeTimePicker extends View {
  public constructor();
  variant: string;
  /** `field`: the picker is presented. */
  open: boolean;
  disabled: boolean;
  label: string;
  hint: string | undefined;
  /** The field's text: the formatted time or the placeholder. */
  displayValue: string;
  textColor: number | undefined;
  tintColor: number | undefined;
  fontSize: number;
  fontAsset: string | undefined;
  fontWeight: string | undefined;
  onIntrinsicSizeChange: (() => void) | undefined;
  /** The time the control shows: the draft while presented, else the value. */
  time: string | undefined;
  minimum: string | undefined;
  maximum: string | undefined;
  /** Minutes between choices: 1, 2, 3, 4, 5, 6, 10, 12, 15, 20 or 30. */
  minuteInterval: number;
  seconds: boolean;
  /** `h12` or `h23`. */
  hourCycle: string;
  /** BCP 47 locale for digits and the AM/PM names. */
  locale: string;
  /** Android Material picker: `dial` or `keyboard` first. */
  inputMode: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Spoken names of the wheels. */
  hourLabel: string;
  minuteLabel: string;
  secondLabel: string;
  dark: boolean;
  animatePresentation: boolean;
  onOpen: (() => void) | undefined;
  onCancel: (() => void) | undefined;
  /** The person moved the control. */
  onTime: ((time: string) => void) | undefined;
  /** The person confirmed the presented picker. */
  onConfirm: ((time: string) => void) | undefined;
}
