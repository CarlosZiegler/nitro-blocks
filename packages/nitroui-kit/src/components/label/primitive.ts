import { definePrimitive } from "../../core";

export type LabelState = { required: boolean; disabled: boolean; invalid: boolean };

export const labelPrimitive = definePrimitive<LabelState, Record<never, never>>()({
  parts: ["root", "text", "indicator"],
});

export function labelName(text: string | undefined, shownText: string | undefined, scopedText: string | undefined) {
  const name = shownText ?? text ?? scopedText;
  return { name, hidden: !name || name === scopedText };
}
