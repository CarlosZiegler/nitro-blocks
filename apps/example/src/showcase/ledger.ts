import type { Copy } from "./copy";

export const currencies = ["EUR", "USD", "GBP"] as const;
export type Currency = (typeof currencies)[number];
export const accounts = {
  EUR: { label: "euro", balance: 842652, rate: 1 },
  USD: { label: "dollar", balance: 125480, rate: 0.92234 },
  GBP: { label: "sterling", balance: 68215, rate: 1.2008 },
} as const;

const merchants = [
  ["cafe", "food", "cup.and.saucer.fill", 675],
  ["train", "transport", "tram.fill", 2870],
  ["northMarket", "grocery", "basket.fill", 5734],
  ["studio", "salary", "arrow.down.left", 365000],
  ["bookshop", "books", "book.closed.fill", 2480],
  ["bakery", "food", "takeoutbag.and.cup.and.straw.fill", 825],
  ["ceramics", "shopping", "bag.fill", 4620],
  ["cinema", "leisure", "film.fill", 1960],
  ["pantry", "grocery", "leaf.fill", 6830],
  ["flower", "shopping", "camera.macro", 2800],
  ["museum", "leisure", "building.columns.fill", 1800],
  ["cloud", "services", "cloud.fill", 1299],
  ["atelier", "shopping", "scissors", 8400],
  ["lake", "transport", "ferry.fill", 1260],
] as const satisfies readonly (readonly [keyof Copy, keyof Copy, string, number])[];

export const ledger = Array.from({ length: 42 }, (_, i) => {
  const [merchant, category, symbol, base] = merchants[i % merchants.length]!;
  const currency = currencies[[0, 2, 0, 0, 1, 0, 1, 0, 2][i % 9]!]!;
  const cents = (category === "salary" ? 1 : -1) * (base + Math.floor(i / merchants.length) * 145);
  return {
    id: String(i),
    merchant,
    category,
    symbol,
    currency,
    cents,
    eur: Math.round(cents * accounts[currency].rate),
    day: 28 - Math.floor((i * 28) / 42),
    time: ["14:26", "09:12", "18:40", "08:00", "13:05", "10:32"][i % 6]!,
  };
}).sort((a, b) => b.day - a.day || b.time.localeCompare(a.time));
export type Transaction = (typeof ledger)[number];

const symbols = { EUR: "€", USD: "$", GBP: "£" };
export function money(cents: number, currency: Currency = "EUR", signed = false) {
  const whole = Math.floor(Math.abs(cents) / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (
    (cents < 0 ? "−" : signed ? "+" : "") +
    symbols[currency] +
    whole +
    "." +
    String(Math.abs(cents) % 100).padStart(2, "0")
  );
}

export function spending(currency: Currency, weekly = false) {
  const days = weekly ? 7 : 28;
  const bars = Array.from({ length: days }, () => 0);
  let income = 0;
  for (const tx of ledger) {
    if ((currency !== "EUR" && tx.currency !== currency) || tx.day <= 28 - days) continue;
    const value = currency === "EUR" ? tx.eur : tx.cents;
    if (value > 0) income += value;
    else bars[tx.day - (29 - days)]! -= value;
  }
  const spent = bars.reduce((a, b) => a + b, 0);
  const limit = { EUR: 200000, USD: 80000, GBP: 70000 }[currency];
  return { bars, spent, income, net: income - spent, limit, average: Math.round(spent / days) };
}
export function enterDigit(value: string, key: string) {
  if (key === "delete") return value.slice(0, -1) || "0";
  if (key === ".") return value.includes(".") ? value : value + ".";
  if (!/^\d$/.test(key) || (value.split(".")[1]?.length ?? 0) >= 2 || value.length >= 10)
    return value;
  return (value === "0" ? "" : value) + key;
}

export const paymentCards = [
  { name: "everyday", kind: "physical", digits: "4186", colors: ["#183E70", "#162339", "#0C1828"] },
  {
    name: "travelCard",
    kind: "virtual",
    digits: "7032",
    colors: ["#14675F", "#125050", "#0C2935"],
  },
  { name: "reserve", kind: "virtual", digits: "5528", colors: ["#50587F", "#303854", "#181B30"] },
] as const;

/** Spending per category this month, largest first, in the account's currency. */
export function categorySpending(currency: Currency) {
  const totals = new Map<keyof Copy, number>();
  for (const tx of ledger) {
    if (tx.category === "salary" || (currency !== "EUR" && tx.currency !== currency)) continue;
    const value = -(currency === "EUR" ? tx.eur : tx.cents);
    totals.set(tx.category, (totals.get(tx.category) ?? 0) + value);
  }
  return [...totals.entries()].map(([key, value]) => ({ key, value })).sort((a, b) => b.value - a.value);
}

/** Spending of the last six months, ending with this one. The earlier months are illustrative. */
export function monthlySpending(currency: Currency) {
  const spent = spending(currency).spent;
  return [0.86, 1.12, 0.94, 1.05, 0.9, 1].map((factor) => Math.round(spent * factor));
}

/** A short, illustrative weekly trend that ends at `last`. */
export function weeklyTrend(last: number, shape: readonly number[]) {
  return shape.map((factor) => Math.round(last * factor));
}

/** Money without cents, shortened above a thousand: €1.2k. For chart labels. */
export function compactMoney(cents: number, currency: Currency = "EUR") {
  const whole = Math.abs(cents) / 100;
  const sign = cents < 0 ? "−" : "";
  const text = whole >= 1000 ? `${(whole / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(Math.round(whole));
  return sign + symbols[currency] + text;
}
