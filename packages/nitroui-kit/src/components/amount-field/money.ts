import { digitLabels, localeNumberFallback } from "../../native/fintech/locale";

/** An amount in integer minor units with an ISO 4217 currency code. */
export interface Money {
  minorUnits: number;
  currency: string;
}

export type AmountDraft = { whole: string; fraction: string; decimal: boolean };
type FormattedMoney = { text: string; fractionStart: number; fractionEnd: number };
const formatters = new Map<string, Intl.NumberFormat>();
// ISO 4217 List One (SIX, 2026-09-17), numeric exponents other than the two-digit default.
// https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml
const digitsByCurrency: Record<string, number> = {
  BIF: 0,
  CLP: 0,
  DJF: 0,
  GNF: 0,
  ISK: 0,
  JPY: 0,
  KMF: 0,
  KRW: 0,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  UYI: 0,
  VND: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
  CLF: 4,
  UYW: 4,
};
const symbols: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  BRL: "R$",
  CAD: "CA$",
  CHF: "CHF",
};

function formatter(locale: string, currency: string, digits: number, signed: boolean) {
  const key = JSON.stringify([locale, currency, digits, signed]);
  const cached = formatters.get(key);
  if (cached) return cached;
  const value = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    ...(signed ? { signDisplay: "exceptZero" } : {}),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (formatters.size >= 32) formatters.clear();
  formatters.set(key, value);
  return value;
}

export function currencyFractionDigits(currency: string): number {
  const code = currency.toUpperCase();
  return Object.prototype.hasOwnProperty.call(digitsByCurrency, code) ? digitsByCurrency[code] : 2;
}

export function isMinorAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function draftFromMinor(value: number, precision: number): AmountDraft {
  const digits = String(Math.abs(isMinorAmount(value) ? value : 0)).padStart(precision + 1, "0");
  if (precision === 0) return { whole: digits, fraction: "", decimal: false };
  const fraction = digits.slice(-precision);
  const decimal = /[1-9]/u.test(fraction);
  return { whole: digits.slice(0, -precision), fraction: decimal ? fraction : "", decimal };
}

export function formatMoneyParts(
  money: Money,
  locale = "en",
  signed = false,
  draft?: AmountDraft,
): FormattedMoney {
  const code = money.currency.toUpperCase();
  const value = isMinorAmount(money.minorUnits) ? money.minorUnits : 0;
  const precision = currencyFractionDigits(code);
  const exact = String(Math.abs(value)).padStart(precision + 1, "0");
  const whole = precision === 0 ? exact : exact.slice(0, -precision);
  const fraction = draft ? draft.fraction : precision === 0 ? "" : exact.slice(-precision);
  const showDecimal = precision > 0 && (draft ? draft.decimal : true);
  try {
    const digits = digitLabels(locale);
    const localizedFraction = [...fraction].map((digit) => digits[Number(digit)]).join("");
    const major = Number(whole);
    // Format only the exact integral portion through ICU. A surrogate preserves the sign of sub-unit amounts.
    const surrogate = major === 0 && value !== 0 ? 1 : major;
    let parts: Intl.NumberFormatPart[];
    const showPlus = signed && value > 0;
    const unsigned = formatter(locale, code, precision, false);
    if (showPlus) {
      try {
        parts = formatter(locale, code, precision, true).formatToParts(surrogate);
      } catch {
        parts = [];
      }
      // Some runtimes ignore signDisplay. Use the locale's signed pattern.
      if (!parts.some((part) => part.type === "plusSign")) {
        parts = unsigned
          .formatToParts(-surrogate)
          .map((part) => (part.type === "minusSign" ? { type: "plusSign", value: "+" } : part));
        if (!parts.some((part) => part.type === "plusSign")) {
          return formatMoneyFallback(code, locale, value, signed, whole, fraction, showDecimal);
        }
      }
    } else {
      parts = unsigned.formatToParts(value < 0 ? -surrogate : surrogate);
    }
    let text = "";
    let fractionStart = 0;
    let fractionEnd = 0;
    for (const part of parts) {
      if (!showDecimal && (part.type === "decimal" || part.type === "fraction")) continue;
      if (part.type === "decimal") fractionStart = text.length;
      const replacement =
        part.type === "minusSign"
          ? "-"
          : part.type === "fraction"
            ? localizedFraction
            : part.type === "integer" && major === 0
              ? digits[0]
              : part.value;
      text += replacement;
      if (part.type === "fraction") fractionEnd = text.length;
    }
    return { text, fractionStart, fractionEnd };
  } catch {
    return formatMoneyFallback(code, locale, value, signed, whole, fraction, showDecimal);
  }
}

function formatMoneyFallback(
  code: string,
  locale: string,
  value: number,
  signed: boolean,
  whole: string,
  fraction: string,
  showDecimal: boolean,
): FormattedMoney {
  const profile = localeNumberFallback(locale);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, profile.group);
  const symbol =
    code === "USD" && locale.toLowerCase().startsWith("pt")
      ? "US$"
      : Object.prototype.hasOwnProperty.call(symbols, code)
        ? symbols[code]
        : code;
  const sign = value < 0 ? "-" : value > 0 && signed ? "+" : "";
  const prefix =
    sign +
    (profile.currencyAfter ? "" : symbol + (code === "BRL" || symbol.length >= 3 ? "\u00a0" : ""));
  const suffix = profile.currencyAfter ? "\u00a0" + symbol : "";
  const start = prefix.length + grouped.length;
  const decimal = showDecimal ? profile.decimal + fraction : "";
  return {
    text: prefix + grouped + decimal + suffix,
    fractionStart: start,
    fractionEnd: start + decimal.length,
  };
}

/** Format an integer amount using the requested locale, without binary floating-point rounding. */
export function formatMoney(money: Money, locale = "en", signed = false): string {
  return formatMoneyParts(money, locale, signed).text;
}
