import { expect, test } from "bun:test";
import { inputGroupPrimitive } from "../src/components/input-group/primitive";
import { createTextModel } from "../src/native/editing/text-model";

test("one editor action passes through the group's refusal gate before it commits", () => {
  let veto = true;
  let active = true;
  const commits: string[] = [];
  const model = createTextModel(() => ({
    defaultValue: "15",
    onValueChange: (_, details) => { if (veto) details.preventDefault(); },
    onValueCommit: (value) => commits.push(value),
  }), false, () => null, () => {}, () => active);
  const api = inputGroupPrimitive.createApi();
  const detach = api.attach(model.actions);
  const actions = api.current!;
  expect(inputGroupPrimitive.parts).toEqual(["root", "prefix", "input", "suffix"]);
  expect(actions.clear("user")).toBe("refused");
  expect(model.get()).toBe("15");
  veto = false;
  expect(actions.clear("user")).toBe("accepted");
  expect(actions.clear("user")).toBe("accepted");
  expect(commits).toEqual([""]);
  active = false;
  detach();
  expect(api.current).toBeUndefined();
  expect(actions.setValue("9")).toBe("unavailable");
});
