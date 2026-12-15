export type FintechLocale = "en" | "de" | "pt" | "fr";

export function fintechLanguage(locale: string): FintechLocale {
  const language = locale.toLowerCase().split(/[-_]/u)[0];
  return language === "de" || language === "pt" || language === "fr" ? language : "en";
}

const fallback = {
  en: { decimal: ".", group: ",", currencyAfter: false },
  de: { decimal: ",", group: ".", currencyAfter: true },
  pt: { decimal: ",", group: ".", currencyAfter: false },
  fr: { decimal: ",", group: "\u202f", currencyAfter: true },
} as const;

export function localeNumberFallback(locale: string) {
  return fallback[fintechLanguage(locale)];
}

export function decimalSeparator(locale: string): string {
  try {
    return (
      new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === "decimal")
        ?.value ?? localeNumberFallback(locale).decimal
    );
  } catch {
    return localeNumberFallback(locale).decimal;
  }
}

const digitCache = new Map<string, readonly string[]>();

export function digitLabels(locale: string): readonly string[] {
  const cached = digitCache.get(locale);
  if (cached) return cached;
  try {
    const format = new Intl.NumberFormat(locale, { useGrouping: false });
    const digits = Array.from({ length: 10 }, (_, digit) => format.format(digit));
    if (digitCache.size >= 24) digitCache.clear();
    digitCache.set(locale, digits);
    return digits;
  } catch {
    return Array.from({ length: 10 }, (_, digit) => String(digit));
  }
}

/** RTL locales supported by the native wallet compositions. */
export function isFintechRtl(locale: string) {
  return /^(ar|ckb|dv|fa|he|ps|sd|ug|ur|yi)([-_]|$)/iu.test(locale);
}
