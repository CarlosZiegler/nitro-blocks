import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AmountField, formatMoney } from "nitro-blocks/amount-field";
import { NativeFintechKey } from "../../../packages/nitro-blocks/src/native/fintech/NativeFintechKey.nitro";
import { NativeMoneyDisplay } from "../../../packages/nitro-blocks/src/native/fintech/NativeMoneyDisplay.nitro";

it("routes native keypad events through controlled amount edits with localized semantics", async () => {
  const keys: NativeFintechKey[] = [];
  let display: NativeMoneyDisplay | undefined;
  registerView("KitFintechKey", () => {
    const key = new NativeFintechKey();
    keys.push(key);
    return key;
  });
  registerView("KitMoneyDisplay", () => {
    display = new NativeMoneyDisplay();
    return display;
  });
  function Amount() {
    const [value, setValue] = useState(0);
    return (
      <AmountField.Root
        label="Transfer amount"
        currency="EUR"
        locale="de-DE"
        value={value}
        onValueChange={setValue}
        limit={300}
        max={9_999}
        maxDigits={2}
      />
    );
  }
  const screen = await render(<Amount />);
  try {
    expect(keys.find((key) => key.label === "Dezimaltrennzeichen")?.glyph).toBe(",");
    const three = keys.find((key) => key.label === "3");
    expect(three?.glyph).toBe("3");
    three?.onKey?.(false, false);
    await waitFor(() => expect(display?.content?.text).toBe("3\u00a0€"));
    keys.find((key) => key.label === "Dezimaltrennzeichen")?.onKey?.(false, false);
    keys.find((key) => key.label === "5")?.onKey?.(false, false);
    await waitFor(() => expect(display?.content?.danger).toBe(true));
    const erase = keys.find((key) => key.label === "Ziffer löschen");
    expect(erase?.repeats).toBe(true);
    erase?.onKey?.(true, false);
    await waitFor(() => expect(display?.content?.danger).toBe(false));
    erase?.onKey?.(true, false);
    three?.onKey?.(false, false);
    three?.onKey?.(false, false);
    three?.onKey?.(false, false);
    await waitFor(() => expect(display?.content?.text).toBe("33\u00a0€"));
    for (let count = 0; count < 2; count++) erase?.onKey?.(true, false);
    await waitFor(() => expect(display?.content?.text).toBe("0\u00a0€"));
  } finally {
    await screen.unmount();
    registerView("KitFintechKey", () => new NativeFintechKey());
    registerView("KitMoneyDisplay", () => new NativeMoneyDisplay());
  }
});

it("preserves credit signs and ISO currency scale on the native JavaScript runtime", () => {
  expect(formatMoney({ currency: "USD", minorUnits: 1 }, "en-US", true)).toBe("+$0.01");
  expect(formatMoney({ currency: "USD", minorUnits: -1 }, "en-US", true)).toBe("-$0.01");
  expect(formatMoney({ currency: "USD", minorUnits: 0 }, "en-US", true)).toBe("$0.00");
  expect(formatMoney({ currency: "HUF", minorUnits: 100_000 }, "en-US", true)).toContain(
    "1,000.00",
  );
  expect(formatMoney({ currency: "COP", minorUnits: 100_000 }, "en-US", true)).toContain(
    "1,000.00",
  );
  expect(formatMoney({ currency: "IQD", minorUnits: 100_000 }, "en-US", true)).toContain("100.000");
});
