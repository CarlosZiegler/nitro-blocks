import { expect, test } from "bun:test";
import { inputPrimitive } from "../src/components/input/primitive";
import { fieldChrome } from "../src/native/editing/field-styles";
import { createTextModel, type TextOptions } from "../src/native/editing/text-model";
import { defaultTokens } from "../src/theme";

test("the input controller reports a request and commits only an accepted owner value", () => {
  const commits: string[] = [];
  let props: TextOptions = { value: "draft", onValueCommit: (value) => commits.push(value) };
  const editor = createTextModel(() => props, false, () => null, () => {});
  const api = inputPrimitive.createApi();
  api.attach(editor.actions);

  expect(api.current?.setValue("kept", "agent")).toBe("requested");
  editor.reconcile();
  expect(commits).toEqual([]);
  expect(api.current?.setValue("kept", "agent")).toBe("requested");
  props = { ...props, value: "kept" };
  editor.reconcile();
  editor.reconcile();
  expect(commits).toEqual(["kept"]);
});

test("field chrome uses the token size, fill and invalid border in both themes", () => {
  for (const tokens of Object.values(defaultTokens)) {
    const state = { disabled: false, invalid: false, focused: false };
    const outline = fieldChrome({ tokens, variant: "outline", size: "md", state });
    expect(outline.layout?.minHeight).toBe(44);
    expect(outline.style).toMatchObject({
      background: tokens.colors.fieldBackground, borderColor: tokens.colors.fieldBorder,
      cornerRadius: tokens.radius.field,
    });
    const filled = fieldChrome({ tokens, variant: "filled", size: "lg", state });
    expect(filled.layout?.minHeight).toBe(52);
    expect(filled.style).toMatchObject({ background: tokens.colors.surfaceSecondary, borderColor: "transparent" });
    const active = fieldChrome({ tokens, variant: "filled", size: "sm", state: { ...state, focused: true } });
    expect(active.layout?.minHeight).toBe(44);
    expect(active.style?.borderColor).toBe(tokens.colors.focus);
    const invalid = fieldChrome({ tokens, variant: "filled", size: "sm", state: { disabled: true, focused: true, invalid: true } });
    expect(invalid.style).toMatchObject({ borderColor: tokens.colors.danger, opacity: tokens.opacity.disabled });
  }
});
