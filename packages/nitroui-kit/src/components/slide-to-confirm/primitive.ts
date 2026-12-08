import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";

export type SlideToConfirmPhase = "idle" | "pending" | "success" | "error";
export type SlideToConfirmState = { phase: SlideToConfirmPhase; disabled: boolean };
export type SlideToConfirmActions = {
  confirm(source?: ActionSource): ActionStatus;
  reset(): ActionStatus;
};
export const slideToConfirmPrimitive = definePrimitive<
  SlideToConfirmState,
  SlideToConfirmActions
>()({
  parts: ["root", "track", "thumb", "label", "status"],
});

export function slideThreshold(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0.5, value))
    : 0.85;
}

export function canConfirmSlide(phase: SlideToConfirmPhase, disabled = false) {
  return !disabled && (phase === "idle" || phase === "error");
}
