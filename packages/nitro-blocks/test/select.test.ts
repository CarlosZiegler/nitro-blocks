import { expect, test } from "bun:test";
import { canSelect } from "../src/components/select/primitive";

test("selection requires an open picker and an enabled known option", () => {
  const option = { key: "high", label: "High" };
  const state = { open: true, disabled: false, value: "normal" };
  expect(canSelect(state, option)).toBe("accepted");
  expect(canSelect(state, undefined)).toBe("unavailable");
  expect(canSelect(state, { ...option, disabled: true })).toBe("disabled");
  expect(canSelect({ ...state, disabled: true }, option)).toBe("disabled");
  expect(canSelect({ ...state, open: false }, option)).toBe("unavailable");
});
