/**
 * Default number text for charts. It is locale-neutral on purpose: digits and a period, no grouping
 * and no words. Apps pass `formatValue` with their own formatter for currency, units and locale.
 */
export function formatChartNumber(value: number, fractionDigits = 2): string {
  if (!Number.isFinite(value)) return "";
  const fixed = value.toFixed(Math.max(0, Math.min(fractionDigits, 6)));
  const trimmed = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return trimmed === "-0" ? "0" : trimmed.replace(/^-/, "−");
}

/** The spoken or tooltip text of one point: "Mar, Spending 42". Parts that are empty drop out. */
export function joinPointText(parts: readonly (string | undefined)[]): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join(", ");
}

export type NumberFormatOptions = Intl.NumberFormatOptions & {
  /** A BCP 47 locale such as `de-DE`; the device locale when omitted. */
  locale?: string;
};

const formatters = new Map<string, Intl.NumberFormat | null>();

/** A cached `Intl.NumberFormat`, or null where the runtime has no `Intl` or rejects the options. */
function intlFormatter(options: NumberFormatOptions): Intl.NumberFormat | null {
  const { locale, ...rest } = options;
  const key = JSON.stringify([locale ?? "", rest]);
  let formatter = formatters.get(key);
  if (formatter === undefined) {
    try {
      formatter = typeof Intl === "object" && Intl.NumberFormat ? new Intl.NumberFormat(locale, rest) : null;
    } catch {
      formatter = null;
    }
    formatters.set(key, formatter);
  }
  return formatter;
}

const SUFFIXES = ["", "K", "M", "B", "T"];

/** `1234` → `1.2K` without `Intl`: the fallback of `formatCompact`. */
function compactFallback(value: number, fractionDigits: number) {
  let scaled = Math.abs(value);
  let index = 0;
  while (scaled >= 1000 && index < SUFFIXES.length - 1) {
    scaled /= 1000;
    index++;
  }
  const text = formatChartNumber(scaled, index === 0 ? 2 : fractionDigits);
  return (value < 0 ? "−" : "") + text + SUFFIXES[index];
}

/**
 * A number formatter for `formatValue`, built once: `numberFormat({ style: "currency", currency:
 * "EUR", locale: "de-DE" })`. Uses `Intl.NumberFormat` and falls back to plain digits where the
 * runtime has no `Intl`.
 */
export function numberFormat(options: NumberFormatOptions = {}): (value: number) => string {
  const formatter = intlFormatter(options);
  const digits = options.maximumFractionDigits ?? 2;
  if (options.notation === "compact" && formatter && !supportsCompact(formatter)) {
    // Some engines (Hermes among them) accept `notation: "compact"` but print full numbers: scale
    // the value and append the suffix ourselves, keeping the locale's digits and currency.
    const { notation: _notation, ...rest } = options;
    const plain = intlFormatter({ ...rest, minimumFractionDigits: 0, maximumFractionDigits: digits });
    return (value) => {
      if (!Number.isFinite(value)) return "";
      let scaled = value;
      let index = 0;
      while (Math.abs(scaled) >= 1000 && index < SUFFIXES.length - 1) {
        scaled /= 1000;
        index++;
      }
      return (plain ?? formatter).format(scaled) + SUFFIXES[index];
    };
  }
  return (value) => {
    if (!Number.isFinite(value)) return "";
    if (formatter) return formatter.format(value);
    return options.notation === "compact" ? compactFallback(value, digits) : formatChartNumber(value, digits);
  };
}

/** Whether a compact formatter really shortens: `12,345` must not come back with its five digits. */
function supportsCompact(formatter: Intl.NumberFormat): boolean {
  try {
    return formatter.format(12345).replace(/\D/g, "").length < 5;
  } catch {
    return false;
  }
}

/** `12400` → `12.4K` (or the locale's short form, such as `12.400` → `12,4 Tsd.`). */
export function formatCompact(value: number, { locale, fractionDigits = 1 }: { locale?: string; fractionDigits?: number } = {}): string {
  return numberFormat({ locale, notation: "compact", maximumFractionDigits: fractionDigits })(value);
}

/** `1234.5, "EUR"` → `€1,234.50` in the locale's form; `compact` gives `€1.2K`. */
export function formatCurrency(
  value: number,
  currency: string,
  { locale, compact = false, fractionDigits }: { locale?: string; compact?: boolean; fractionDigits?: number } = {},
): string {
  const format = numberFormat({
    locale,
    style: "currency",
    currency,
    ...(compact ? { notation: "compact", maximumFractionDigits: fractionDigits ?? 1 } : {}),
    ...(fractionDigits !== undefined && !compact ? { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits } : {}),
  });
  const text = format(value);
  // Without Intl, keep the code visible so the amount is never ambiguous.
  return intlFormatter({ locale, style: "currency", currency }) ? text : `${text} ${currency}`;
}

/** A ratio as a percentage: `0.256` → `26%`. */
export function formatPercent(ratio: number, { locale, fractionDigits = 0 }: { locale?: string; fractionDigits?: number } = {}): string {
  const format = numberFormat({ locale, style: "percent", maximumFractionDigits: fractionDigits });
  if (intlFormatter({ locale, style: "percent", maximumFractionDigits: fractionDigits })) return format(ratio);
  return `${formatChartNumber(ratio * 100, fractionDigits)}%`;
}
