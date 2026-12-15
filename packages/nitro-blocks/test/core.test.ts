import { expect, test } from "bun:test";
import { createController, createValue, type ValueOptions } from "../src/core";

test("detaching a controller binding preserves the newer owner", () => {
  const api = createController<{ read(): string }>();
  const detachOld = api.attach({ read: () => "old" });
  const detachCurrent = api.attach({ read: () => "current" });
  detachOld();
  expect(api.current?.read()).toBe("current");
  detachCurrent();
  expect(api.current).toBeUndefined();
});

test("controlled values stay with the owner and report requested and accepted changes", () => {
  const received: string[] = [];
  let options: ValueOptions<number> = {
    value: 0,
    onValueChange: (_, details) => received.push(details.source),
  };
  const value = createValue(() => options, -1);
  expect(value.change(2, "agent")).toBe("requested");
  expect(value.get()).toBe(0);
  options = {
    value: 0,
    onValueChange: (next, details) => {
      received.push(details.source);
      options.value = next;
    },
  };
  expect(value.change(2, "api")).toBe("accepted");
  expect(value.get()).toBe(2);
  expect(received).toEqual(["agent", "api"]);
});

test("an interaction commits its final changed value once and ignores disabled edits", () => {
  const commits: number[] = [];
  const options: ValueOptions<number> = {
    defaultValue: 1,
    onValueChange: (next, details) => {
      if (next === 4) details.preventDefault();
    },
    onValueCommit: (next) => commits.push(next),
  };
  const value = createValue(() => options, 0);
  const drag = value.begin("user");
  expect(value.change(2, "user")).toBe("accepted");
  expect(value.change(3, "user")).toBe("accepted");
  expect(value.change(4, "user")).toBe("refused");
  drag.commit();
  drag.commit();
  options.disabled = true;
  expect(value.change(5, "agent")).toBe("disabled");
  expect(value.get()).toBe(3);
  expect(commits).toEqual([3]);
});

test("does not commit an unchanged drag or a controlled refusal", () => {
  const commits: number[] = [];
  const value = createValue(() => ({ value: 1, onValueCommit: (next) => commits.push(next) }), 0);
  value.begin("user").commit();
  const drag = value.begin("user");
  expect(value.change(5, "user")).toBe("requested");
  drag.commit();
  expect(commits).toEqual([]);
});

test("null is a controlled value and a valid uncontrolled default", () => {
  const controlled = createValue<string | null>(() => ({ value: null }), "");
  expect(controlled.change("item", "agent")).toBe("requested");
  expect(controlled.get()).toBeNull();
  const uncontrolled = createValue<string | null>(() => ({ defaultValue: null }), "");
  expect(uncontrolled.get()).toBeNull();
});
