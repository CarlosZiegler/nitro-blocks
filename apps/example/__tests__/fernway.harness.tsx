import { expect, it } from "nitro-ui-harness";
import { accounts, currencies, enterDigit, ledger, money, spending } from "../src/showcase/ledger";

it("reconciles daily spending with the deterministic transaction history", () => {
  expect(new Set(ledger.map((row) => row.id)).size).toBe(42);
  for (const currency of currencies) {
    for (const weekly of [true, false]) {
      const expected = ledger
        .filter(
          (row) =>
            row.cents < 0 &&
            (!weekly || row.day >= 22) &&
            (currency === "EUR" || row.currency === currency),
        )
        .reduce((sum, row) => sum - (currency === "EUR" ? row.eur : row.cents), 0);
      const stats = spending(currency, weekly);
      expect(stats.spent).toBe(expected);
      expect(stats.net).toBe(stats.income - expected);
      expect(stats.bars.length).toBe(weekly ? 7 : 28);
    }
  }
  expect(money(accounts.EUR.balance)).toBe("€8,426.52");
});

it("keeps an editable decimal point, two minor units and a nonempty amount", () => {
  let amount = "0";
  for (const key of ["0", ".", ".", "0", "5", "9"]) amount = enterDigit(amount, key);
  expect(amount).toBe("0.05");
  for (let i = 0; i < 5; i++) amount = enterDigit(amount, "delete");
  expect(amount).toBe("0");
});
