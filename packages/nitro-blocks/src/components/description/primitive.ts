import { definePrimitive } from "../../core";

export type DescriptionState = { disabled: boolean };

export const descriptionPrimitive = definePrimitive<DescriptionState, Record<never, never>>()({
  parts: ["root", "text"],
});
