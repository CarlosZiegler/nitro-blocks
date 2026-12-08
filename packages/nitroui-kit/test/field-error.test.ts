import { expect, test } from "bun:test";
import { fieldErrorAnnouncement, fieldErrorPrimitive } from "../src/components/field-error/primitive";
import { errorStyle } from "../src/native/editing/field-styles";
import { defaultTokens } from "../src/theme";

test("an alert announces each appearance and replacement once", () => {
  expect(fieldErrorAnnouncement(undefined, "Required")).toBe("Required");
  expect(fieldErrorAnnouncement("Required", "Required")).toBeUndefined();
  expect(fieldErrorAnnouncement("Required", "Too short")).toBe("Too short");
  expect(fieldErrorAnnouncement("Too short", "")).toBeUndefined();
  expect(fieldErrorAnnouncement("", "Too short")).toBe("Too short");
});

test("the visible alert uses the semantic danger token", () => {
  const tokens = defaultTokens.dark;
  expect(fieldErrorPrimitive.parts).toEqual(["root", "text"]);
  expect(errorStyle({ tokens }).text?.color).toBe(tokens.colors.danger);
});
