import { expect, test } from "bun:test";
import { controlFieldPrimitive, pressControlField, pressControlFieldHandler } from "../src/components/control-field/primitive";
import type { ActionSource } from "../src/core";

test("the field forwards its source and current target's status for switch and stepper APIs", () => {
  const sources: (ActionSource | undefined)[] = [];
  const toggle = (source?: ActionSource) => { sources.push(source); return "requested" as const; };
  const increment = (source?: ActionSource) => { sources.push(source); return "accepted" as const; };
  const api = controlFieldPrimitive.createApi();
  api.attach({ press: (source = "api") => pressControlField({ controlApi: { current: { toggle } } }, source) });
  expect(api.current?.press("agent")).toBe("requested");
  expect(pressControlField({ controlApi: { current: { increment } } }, "user")).toBe("accepted");
  expect(sources).toEqual(["agent", "user"]);
});

test("the settled row action invokes explicit handlers and leaves target controller edits to the target", () => {
  const sources: ActionSource[] = [];
  const controlApi = { current: { toggle: () => { throw new Error("Unexpected target invocation"); } } };
  expect(pressControlFieldHandler({ controlApi }, "agent")).toBe("unavailable");
  expect(pressControlFieldHandler({ controlApi, onPress: (details) => sources.push(details.source) }, "agent")).toBe("accepted");
  expect(pressControlFieldHandler({ onPress: (details) => details.preventDefault() }, "agent")).toBe("refused");
  expect(sources).toEqual(["agent"]);
});

test("a disabled row or prevented action does not invoke its trailing control", () => {
  let calls = 0;
  const controlApi = { current: { toggle: () => { calls += 1; return "accepted" as const; } } };
  expect(pressControlField({ disabled: true, controlApi }, "user")).toBe("disabled");
  expect(pressControlField({ controlApi, onPress: (details) => details.preventDefault() }, "agent")).toBe("refused");
  expect(pressControlField({}, "api")).toBe("unavailable");
  expect(calls).toBe(0);
});
