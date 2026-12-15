import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Keypad, type KeypadKey } from "nitro-blocks/keypad";

it("activates a localized native keypad key through its accessibility element", async () => {
  const events: [KeypadKey, string, boolean][] = [];
  await render(
    <Keypad.Root
      label="Keyboard"
      locale="pt-BR"
      decimal
      onKeyPress={(key, details) => events.push([key, details.source, details.fromTouch])}
    />,
  );
  expect(new ExampleSupport().activateAccessibilityElement("Separador decimal")).toBe(true);
  await waitFor(() => expect(events).toEqual([["decimal", "user", false]]));
});
