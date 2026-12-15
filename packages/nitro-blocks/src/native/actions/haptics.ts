import { Haptics } from "./Haptics.nitro";

export type HapticStyle = "light" | "medium" | "heavy";
export type HapticNotification = "success" | "warning" | "error";

let service: Haptics | undefined;
const haptics = () => (service ??= new Haptics());

/** A short tap the person feels when their touch activates a control. The OS setting can mute it. */
export function impact(style: HapticStyle) {
  haptics().impact(style);
}

/** The tick iOS plays when a selection changes under the person's finger. */
export function selectionChanged() {
  haptics().selection();
}

/** The pattern iOS plays for a task's outcome, e.g. with a success or error toast. */
export function notify(type: HapticNotification) {
  haptics().notify(type);
}
