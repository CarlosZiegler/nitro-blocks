import { definePrimitive } from "../../core";

export type FieldErrorState = { visible: boolean };

export const fieldErrorPrimitive = definePrimitive<FieldErrorState, Record<never, never>>()({
  parts: ["root", "text"],
});

export { errorAnnouncement as fieldErrorAnnouncement } from "../../native/editing/text-model";
