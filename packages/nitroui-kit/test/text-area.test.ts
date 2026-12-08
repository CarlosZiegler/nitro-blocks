import { expect, test } from "bun:test";
import {
  counterText,
  limitAnnouncement,
  spokenCounter,
  textAreaPrimitive,
  textAreaRows,
} from "../src/components/text-area/primitive";
import { createTextModel, type TextOptions } from "../src/native/editing/text-model";
import { textAreaEditorLayout, textAreaEditorStyle } from "../src/components/text-area/styles";
import { defaultTokens } from "../src/theme";

test("the multiline editor retains a 44-point target in the compact size", () => {
  const tokens = defaultTokens.light;
  const state = { disabled: false, invalid: false, focused: false, empty: true, full: false };
  expect(textAreaEditorStyle({ tokens, variant: "outline", size: "sm", state }).layout.minHeight).toBe(44);
  expect(textAreaEditorStyle({ tokens, variant: "outline", size: "lg", state }).layout.minHeight).toBe(52);
  expect(textAreaEditorLayout({ minHeight: 32 }).minHeight).toBe(44);
});

function mount(options: TextOptions) {
  return createTextModel(
    () => options,
    true,
    () => null,
    () => {},
  );
}

test("a text area keeps line breaks and still refuses text beyond its limit", () => {
  const area = mount({ maxLength: 12 });
  expect(area.actions.setValue("one\ntwo", "agent")).toBe("accepted");
  expect(area.get()).toBe("one\ntwo");
  expect(area.actions.setValue("one\ntwo\nthree", "agent")).toBe("refused");
  expect(area.get()).toBe("one\ntwo");
  expect(area.actions.clear("api")).toBe("accepted");
  expect(area.get()).toBe("");
});

test("a controlled text area leaves a refused draft with its owner and a disabled one untouched", () => {
  const refusing = mount({
    value: "kept",
    onValueChange: (_, details) => details.preventDefault(),
  });
  expect(refusing.actions.setValue("typed", "user")).toBe("refused");
  expect(refusing.get()).toBe("kept");
  const disabled = mount({ defaultValue: "locked", disabled: true });
  expect(disabled.actions.setValue("open", "agent")).toBe("disabled");
  expect(disabled.actions.submit("agent")).toBe("disabled");
});

test("a text area has no submit action and names its counter part", () => {
  expect(textAreaPrimitive.parts).toContain("counter");
  expect(mount({}).actions.submit("user")).toBe("unavailable");
});

test("rows stay fixed, or grow between the minimum and the maximum", () => {
  expect(textAreaRows("fixed", 4, 9)).toEqual({ minRows: 4, maxRows: 4 });
  expect(textAreaRows("fixed")).toEqual({ minRows: 3, maxRows: 3 });
  expect(textAreaRows("growing", 2, 6)).toEqual({ minRows: 2, maxRows: 6 });
  expect(textAreaRows("growing", 5, 2)).toEqual({ minRows: 5, maxRows: 5 });
  expect(textAreaRows("growing", 0, 0)).toEqual({ minRows: 1, maxRows: 0 });
});

test("the counter shows the count against its limit and announces the limit once", () => {
  expect(counterText(12, 280)).toBe("12/280");
  expect(counterText(12, undefined)).toBe("12");
  expect(limitAnnouncement(false, true, "280 of 280 characters")).toBe("280 of 280 characters");
  expect(limitAnnouncement(true, true, "280 of 280 characters")).toBeUndefined();
  expect(limitAnnouncement(true, false, "279 of 280 characters")).toBeUndefined();
  expect(limitAnnouncement(false, true, undefined)).toBeUndefined();
});

test("the editor speaks the localized count, else the count on screen", () => {
  const label = (count: number, limit: number | undefined) => `${count} of ${limit} characters`;
  expect(spokenCounter(5, 20, label, "15 left")).toBe("5 of 20 characters");
  expect(spokenCounter(5, 20, undefined, "15 left")).toBe("15 left");
  expect(spokenCounter(5, 20, undefined, undefined)).toBe("5/20");
  expect(spokenCounter(5, undefined, undefined, undefined)).toBeUndefined();
});
