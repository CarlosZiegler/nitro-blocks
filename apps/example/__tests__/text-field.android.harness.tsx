import { expect, it, render } from "nitro-ui-harness";
import { TextField, textFieldPrimitive } from "nitro-blocks/text-field";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("submits once per hardware Enter and once for the keyboard's Done action", async () => {
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  const submitted: string[] = [];
  await render(
    <TextField.Root
      label="City"
      defaultValue="Berlin"
      returnKey="done"
      api={api}
      onSubmit={(value) => submitted.push(value)}
    />,
  );

  expect(api.current?.focus()).toBe("accepted");
  expect(probe.pressReturn(true)).toBe(true);
  expect(submitted).toEqual(["Berlin"]);
  expect(probe.pressReturn(false)).toBe(true);
  expect(submitted).toEqual(["Berlin", "Berlin"]);
});
