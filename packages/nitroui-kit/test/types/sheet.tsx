import { Sheet, sheetPrimitive, sheetRouteOptions } from "../../src/components/sheet";

export const sheetOptions = sheetRouteOptions({ variant: "stepped", detents: [0.25, 0.6, 1] });
export const sheetHandle = <Sheet.Handle part="handle" />;

export const tooManyDetents = sheetRouteOptions({
  variant: "stepped",
  // @ts-expect-error Both platforms can share at most three detents.
  detents: [0.25, 0.5, 0.75, 1],
});

const api = sheetPrimitive.createApi();
// @ts-expect-error Only sources are accepted by the controller.
api.current?.open("half");
// @ts-expect-error The native route has no title bar part.
export const invalidSheetPart = <Sheet.Handle part="titleBar" />;
// @ts-expect-error Sheet route variants are half, full and stepped.
export const invalidSheetVariant = sheetRouteOptions({ variant: "medium" });
