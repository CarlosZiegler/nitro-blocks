import { expect, test } from "bun:test";
import { labelName, labelPrimitive } from "../src/components/label/primitive";
import { labelStyle } from "../src/native/editing/field-styles";
import { defaultTokens } from "../src/theme";

test("a label has a dedicated required indicator and uses the invalid and disabled tokens", () => {
  const tokens = defaultTokens.dark;
  expect(labelPrimitive.parts).toEqual(["root", "text", "indicator"]);
  expect(labelStyle({ tokens, state: { disabled: true, invalid: true } })).toMatchObject({
    text: { color: tokens.colors.danger, fontWeight: "semibold" },
    style: { opacity: tokens.opacity.disabled },
  });
});

test("compound text supplies the spoken name and empty labels remain hidden", () => {
  expect(labelName(undefined, undefined, undefined)).toEqual({ name: undefined, hidden: true });
  expect(labelName(undefined, "Email", undefined)).toEqual({ name: "Email", hidden: false });
  expect(labelName("Name", "Given name", "Name")).toEqual({ name: "Given name", hidden: false });
  expect(labelName(undefined, undefined, "Email")).toEqual({ name: "Email", hidden: true });
});
