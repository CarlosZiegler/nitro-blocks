import { describe, expect, test } from "bun:test";
import {
  currencyFractionDigits,
  draftFromMinor,
  formatMoney,
  formatMoneyParts,
} from "../src/components/amount-field/money";
import { amountEditMaximum, editAmount } from "../src/components/amount-field/primitive";
import { decimalSeparator } from "../src/native/fintech/locale";

describe("Currency entry", () => {
  test("preserves the full safe integer with localized separators and fractions", () => {
    const minorUnits = Number.MAX_SAFE_INTEGER;
    expect(formatMoney({ currency: "USD", minorUnits })).toBe("$90,071,992,547,409.91");
    expect(formatMoney({ currency: "EUR", minorUnits: -101 }, "de-DE")).toBe("-1,01\u00a0€");
    expect(formatMoney({ currency: "USD", minorUnits: 1 }, "en-US", true)).toBe("+$0.01");
    expect(formatMoney({ currency: "USD", minorUnits: -1 }, "en-US")).toBe("-$0.01");
    expect(currencyFractionDigits("JPY")).toBe(0);
    expect(currencyFractionDigits("KWD")).toBe(3);
  });

  test.each([
    ["HUF", 2, "1,000.00"],
    ["COP", 2, "1,000.00"],
    ["IQD", 3, "100.000"],
    ["ISK", 0, "100,000"],
    ["CLF", 4, "10.0000"],
    ["JPY", 0, "100,000"],
    ["KWD", 3, "100.000"],
  ] as const)("uses the ISO 4217 scale for %s", (currency, exponent, amount) => {
    expect(currencyFractionDigits(currency)).toBe(exponent);
    expect(formatMoney({ currency, minorUnits: 100_000 }, "en-US")).toContain(amount);
  });

  test("retains a localized credit sign when the runtime ignores signDisplay", () => {
    const original = Intl.NumberFormat;
    class UnsignedNumberFormat extends original {
      constructor(locale?: string, options?: Intl.NumberFormatOptions) {
        super(locale, { ...options, signDisplay: undefined });
      }
    }
    Intl.NumberFormat = UnsignedNumberFormat as typeof Intl.NumberFormat;
    try {
      expect(formatMoney({ currency: "EUR", minorUnits: 1 }, "de-AT", true)).toContain("+");
      expect(formatMoney({ currency: "EUR", minorUnits: 0 }, "de-AT", true)).not.toContain("+");
    } finally {
      Intl.NumberFormat = original;
    }
  });

  test("normalizes the minus sign from locales that use the mathematical minus", () => {
    const text = formatMoney({ currency: "SEK", minorUnits: -101 }, "sv-SE");
    expect(text).toStartWith("-");
    expect(text).not.toContain("−");
  });

  test("combines the minor-unit maximum with the whole digit limit", () => {
    expect(amountEditMaximum(2, 50_000, 2)).toBe(9_999);
    expect(amountEditMaximum(3, 5_000, 2)).toBe(5_000);
    expect(amountEditMaximum(0, undefined, 2)).toBe(99);
    expect(amountEditMaximum(4)).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("uses a Hermes-safe fallback when ICU is unavailable", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "Intl");
    Object.defineProperty(globalThis, "Intl", { configurable: true, value: undefined });
    try {
      expect(formatMoney({ currency: "EUR", minorUnits: 123450 }, "fr-FR")).toBe(
        "1\u202f234,50\u00a0€",
      );
      expect(formatMoney({ currency: "JPY", minorUnits: 1200 })).toBe("¥1,200");
      expect(formatMoney({ currency: "USD", minorUnits: -1 }, "en-US")).toBe("-$0.01");
      expect(formatMoney({ currency: "USD", minorUnits: 1 }, "en-US", true)).toBe("+$0.01");
      expect(currencyFractionDigits("CLF")).toBe(4);
      expect(currencyFractionDigits("__proto__")).toBe(2);
      expect(decimalSeparator("pt-BR")).toBe(",");
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "Intl", descriptor);
    }
  });

  test("retains a partial decimal, supports repeat deletion and rejects overflow", () => {
    const start = draftFromMinor(0, 2);
    const major = editAmount(start, 5, 2)!;
    const separator = editAmount(major.draft, "decimal", 2)!;
    expect(separator.value).toBe(500);
    const fraction = editAmount(separator.draft, 0, 2)!;
    expect(
      formatMoneyParts(
        { currency: "USD", minorUnits: fraction.value },
        "en-US",
        false,
        fraction.draft,
      ),
    ).toEqual({
      text: "$5.0",
      fractionStart: 2,
      fractionEnd: 4,
    });
    const final = editAmount(fraction.draft, 6, 2)!;
    expect(final.value).toBe(506);
    expect(editAmount(final.draft, 7, 2)).toBeUndefined();
    expect(editAmount(final.draft, "backspace", 2)?.value).toBe(500);
    expect(editAmount(start, "decimal", 0)).toBeUndefined();
    expect(editAmount(draftFromMinor(Number.MAX_SAFE_INTEGER, 0), 1, 0)).toBeUndefined();
  });
});
