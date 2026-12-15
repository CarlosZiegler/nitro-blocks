import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";

export type SheetState = { open: boolean; disabled: boolean };
export type SheetActions = {
  open(source?: ActionSource): ChangeStatus;
  close(source?: ActionSource): ChangeStatus;
};
export type SheetDetents =
  | readonly [number]
  | readonly [number, number]
  | readonly [number, number, number];
export type SheetPresentation =
  | { variant: "half" | "full" }
  | { variant: "stepped"; detents: SheetDetents; initial?: number | "last" };

export const sheetPrimitive = definePrimitive<SheetState, SheetActions>()({
  parts: ["trigger", "content", "title", "handle", "footer", "close"],
});

export function sheetRouteOptions(options: SheetPresentation) {
  const detents =
    options.variant === "stepped" ? options.detents : [options.variant === "half" ? 0.5 : 1];
  if (
    !detents.length ||
    detents.length > 3 ||
    detents.some(
      (detent, index) =>
        !Number.isFinite(detent) ||
        detent <= 0 ||
        detent > 1 ||
        (index > 0 && detent <= detents[index - 1]),
    )
  ) {
    throw new RangeError("Sheet detents must be increasing fractions above zero and at most one.");
  }
  const initial = options.variant === "stepped" ? (options.initial ?? 0) : 0;
  if (
    typeof initial === "number" &&
    (!Number.isInteger(initial) || initial < 0 || initial >= detents.length)
  ) {
    throw new RangeError("Sheet initial detent must index a configured detent.");
  }
  return {
    presentation: "modal" as const,
    headerShown: false,
    sheetAllowedDetents: [...detents],
    sheetInitialDetentIndex: initial,
    sheetGrabberVisible: false,
  };
}
