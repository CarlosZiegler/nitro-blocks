import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import {
  colorPickerPrimitive,
  createColorPickerModel,
  isValidHexColor,
  normalizeHexColor,
  sameHexColor,
  type ColorPickerOptions,
} from "../src/components/color-picker/primitive";

const swatches = [
  { value: "#0054c6", label: "Ocean" },
  { value: "#15803d", label: "Forest" },
  { value: "#2563eb", label: "Cobalt", disabled: true },
];

test("hex normalization supports 3, 4, 6, and 8 digit formats and alpha policy", () => {
  expect(normalizeHexColor("#abc", false)).toBe("#AABBCC");
  expect(normalizeHexColor("0054c6", false)).toBe("#0054C6");
  expect(normalizeHexColor("#0054c680", false)).toBe("#0054C6");
  expect(normalizeHexColor("#0054c680", true)).toBe("#0054C680");
  expect(normalizeHexColor("#f0a8", true)).toBe("#FF00AA88");
  expect(normalizeHexColor("not-a-color", true)).toBeUndefined();
  expect(isValidHexColor("#123456")).toBe(true);
  expect(isValidHexColor("red")).toBe(false);
  expect(sameHexColor("#0054c6", "#0054C6FF")).toBe(true);
  expect(sameHexColor("#0054c680", "#0054C6")).toBe(false);
  expect(sameHexColor("#0054c680", "#0054C6", false)).toBe(true);
});

test("ColorPicker applies the current alpha policy when matching disabled and enabled swatches", () => {
  const alphaSwatches = [
    { value: "#0054c680", label: "Translucent Ocean" },
    { value: "#0000ff80", label: "Translucent Blue", disabled: true },
  ];
  const opaqueModel = createColorPickerModel(() => ({
    supportsAlpha: false,
    swatches: alphaSwatches,
  }));
  expect(opaqueModel.get()).toBe("#0054C6");
  expect(sameHexColor(opaqueModel.get(), alphaSwatches[0]!.value, false)).toBe(true);
  expect(opaqueModel.actions.setColor("#0000FF80", "agent")).toBe("disabled");
  expect(opaqueModel.actions.setColor("#0000FF", "user")).toBe("disabled");
  expect(opaqueModel.get()).toBe("#0054C6");

  const alphaModel = createColorPickerModel(() => ({
    supportsAlpha: true,
    swatches: alphaSwatches,
  }));
  expect(alphaModel.actions.setColor("#0000FF80", "agent")).toBe("disabled");
  expect(alphaModel.actions.setColor("#0000FF", "agent")).toBe("accepted");
  expect(alphaModel.get()).toBe("#0000FF");
});

test("ColorPicker updates uncontrolled color, preserves source, and respects disabled swatches", () => {
  const sources: ActionSource[] = [];
  const model = createColorPickerModel(() => ({
    swatches,
    onValueChange: (_, details) => sources.push(details.source),
  }));
  expect(model.get()).toBe("#0054C6");
  expect(model.actions.setColor("#15803d", "user")).toBe("accepted");
  expect(model.get()).toBe("#15803D");
  expect(model.actions.setColor("#2563eb", "agent")).toBe("disabled");
  expect(model.actions.setColor("invalid", "api")).toBe("refused");
  expect(model.get()).toBe("#15803D");
  expect(sources).toEqual(["user"]);
});

test("ColorPicker preserves controlled ownership, supports cancellation, and attaches controller", () => {
  const options: ColorPickerOptions = { value: "#0054C6", supportsAlpha: true };
  const model = createColorPickerModel(() => options);
  const api = colorPickerPrimitive.createApi();
  const detach = api.attach(model.actions);

  expect(api.current?.setColor("#15803d80", "agent")).toBe("requested");
  expect(model.get()).toBe("#0054C6");

  options.onValueChange = (_, details) => details.preventDefault();
  expect(api.current?.setColor("#15803d80", "user")).toBe("refused");

  options.disabled = true;
  expect(api.current?.setColor("#15803d80", "api")).toBe("disabled");

  options.disabled = false;
  options.value = "#15803D80";
  expect(model.get()).toBe("#15803D80");
  detach();
  expect(api.current).toBeUndefined();
});
