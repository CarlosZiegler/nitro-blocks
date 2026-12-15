import { expect, test } from "bun:test";
import { activeCodeSlot, codeLength, codePolicy, inputOTPPrimitive } from "../src/components/input-otp/primitive";
import { createTextModel, type TextOptions } from "../src/native/editing/text-model";

test("the reported end caret activates the next slot or stays on the last digit of a full code", () => {
  expect(activeCodeSlot(3, 6, true)).toBe(3);
  expect(activeCodeSlot(6, 6, true)).toBe(5);
  expect(activeCodeSlot(0, 6, true)).toBe(0);
});

test("the one-time code accepts formatted paste and validates the agent's exact digits", () => {
  const commits: string[] = [];
  const model = createTextModel(() => ({ onValueCommit: (code) => commits.push(code) }),
    false, () => null, () => {}, undefined, () => codePolicy(6));
  const api = inputOTPPrimitive.createApi();
  api.attach(model.actions);
  expect(api.current?.setValue("1-23456", "agent")).toBe("refused");
  expect(api.current?.setValue("1234567", "agent")).toBe("refused");
  expect(api.current?.setValue(" 12-34\n567 ", "user")).toBe("accepted");
  expect(api.current?.setValue("123456", "user")).toBe("accepted");
  expect(model.get()).toBe("123456");
  expect(commits).toEqual(["123456"]);
});

test("a controlled code can refuse a request and a disabled code refuses a clear", () => {
  const commits: string[] = [];
  let props: TextOptions = { value: "1", onValueCommit: (code) => commits.push(code) };
  const model = createTextModel(() => props, false, () => null, () => {}, undefined, () => codePolicy(4));
  expect(model.actions.setValue("1234", "agent")).toBe("requested");
  model.reconcile();
  expect(commits).toEqual([]);
  props = { ...props, disabled: true };
  expect(model.actions.clear("user")).toBe("disabled");
  expect(model.get()).toBe("1");
});

test("shrinking a code field drops the removed digits and clamps its caret", () => {
  let length = codeLength();
  const model = createTextModel(() => ({ defaultValue: "123456" }), false, () => null,
    () => {}, undefined, () => codePolicy(length));
  expect(codeLength(0)).toBe(6);
  length = 4;
  model.reconcile();
  expect(model.get()).toBe("1234");
  length = 6;
  expect(model.get()).toBe("1234");
  expect(activeCodeSlot(6, length, true)).toBe(5);
  expect(activeCodeSlot(0, length, false)).toBe(-1);
});
