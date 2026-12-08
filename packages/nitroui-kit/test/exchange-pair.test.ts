import { expect, test } from "bun:test";
import { createExchangeDirection } from "../src/components/exchange-pair/primitive";
import type { ValueOptions } from "../src/core";

test("reverses an uncontrolled quote and waits for its controlled owner", () => {
  let options: ValueOptions<boolean> = {};
  const model = createExchangeDirection(() => options);
  expect(model.swap()).toBe("accepted");
  expect(model.get()).toBe(true);
  options = { value: false };
  expect(model.swap("user")).toBe("requested");
  expect(model.get()).toBe(false);
  options.onValueChange = (next, details) => {
    expect(details.source).toBe("agent");
    options = { ...options, value: next };
  };
  expect(model.swap("agent")).toBe("accepted");
  expect(model.get()).toBe(true);
});
