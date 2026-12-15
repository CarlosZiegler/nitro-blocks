import { addDays, parts, type CivilDate, type Weekday } from "./civil";

/**
 * Localized names for a calendar, read from `Intl.DateTimeFormat#format` one field at a time.
 * `formatToParts` is never used: Hermes builds lack it or return unreliable parts. Every value is
 * checked, and a missing or numeric result falls back to built-in English, German, French and
 * Portuguese tables, then to English.
 */
export interface CalendarLocale {
  locale: string;
  /** 0 is Sunday. */
  firstWeekday: Weekday;
  /** Indexed from Sunday. */
  weekdaysNarrow: readonly string[];
  weekdaysShort: readonly string[];
  weekdaysLong: readonly string[];
  /** Indexed from January. */
  monthsLong: readonly string[];
  monthsShort: readonly string[];
  /** `{month}` and `{year}`, e.g. `{month} {year}` or `{month} de {year}`. */
  monthTitlePattern: string;
  /** `{weekday}`, `{day}`, `{month}` and `{year}`, for spoken day names. */
  dayLabelPattern: string;
  /** `{day}` and `{month}` with the short month, e.g. `{month} {day}` or `{day} {month}`. */
  shortDatePattern: string;
}

type Table = Omit<CalendarLocale, "locale" | "firstWeekday">;

const fallbackTables: Record<string, Table> = {
  en: {
    weekdaysNarrow: ["S", "M", "T", "W", "T", "F", "S"],
    weekdaysShort: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    weekdaysLong: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    monthsLong: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    monthsShort: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    monthTitlePattern: "{month} {year}",
    dayLabelPattern: "{weekday}, {month} {day}, {year}",
    shortDatePattern: "{month} {day}",
  },
  de: {
    weekdaysNarrow: ["S", "M", "D", "M", "D", "F", "S"],
    weekdaysShort: ["So.", "Mo.", "Di.", "Mi.", "Do.", "Fr.", "Sa."],
    weekdaysLong: ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"],
    monthsLong: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
    monthsShort: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
    monthTitlePattern: "{month} {year}",
    dayLabelPattern: "{weekday}, {day}. {month} {year}",
    shortDatePattern: "{day}. {month}",
  },
  fr: {
    weekdaysNarrow: ["D", "L", "M", "M", "J", "V", "S"],
    weekdaysShort: ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."],
    weekdaysLong: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"],
    monthsLong: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    monthsShort: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
    monthTitlePattern: "{month} {year}",
    dayLabelPattern: "{weekday} {day} {month} {year}",
    shortDatePattern: "{day} {month}",
  },
  pt: {
    weekdaysNarrow: ["D", "S", "T", "Q", "Q", "S", "S"],
    weekdaysShort: ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."],
    weekdaysLong: ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"],
    monthsLong: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
    monthsShort: ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."],
    monthTitlePattern: "{month} de {year}",
    dayLabelPattern: "{weekday}, {day} de {month} de {year}",
    shortDatePattern: "{day} de {month}",
  },
};

/** Regions whose week starts on Sunday or Saturday (CLDR); every other region starts on Monday. */
const sundayRegions = new Set([
  "AG", "AS", "BD", "BR", "BS", "BT", "BW", "BZ", "CA", "CN", "CO", "DM", "DO", "ET", "GT", "GU",
  "HK", "HN", "ID", "IL", "IN", "JM", "JP", "KE", "KH", "KR", "LA", "MH", "MM", "MO", "MT", "MX",
  "MZ", "NI", "NP", "PA", "PE", "PH", "PK", "PR", "PT", "PY", "SA", "SG", "SV", "TH", "TT", "TW",
  "UM", "US", "VE", "VI", "WS", "YE", "ZA", "ZW",
]);
const saturdayRegions = new Set(["AE", "AF", "BH", "DJ", "DZ", "EG", "IQ", "IR", "JO", "KW", "LY", "OM", "QA", "SD", "SY"]);
const defaultRegions: Record<string, string> = {
  en: "US", pt: "BR", de: "DE", fr: "FR", es: "ES", it: "IT", ja: "JP", ko: "KR", zh: "CN", he: "IL",
  ar: "EG", fa: "IR", hi: "IN", nl: "NL", sv: "SE", pl: "PL", ru: "RU", tr: "TR",
};

function hasIntl() {
  return typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function";
}

/** The runtime's default locale, or `en-US`. */
export function runtimeLocale(): string {
  if (!hasIntl()) return "en-US";
  try {
    const resolved = new Intl.DateTimeFormat().resolvedOptions().locale;
    return typeof resolved === "string" && resolved.length > 0 ? resolved : "en-US";
  } catch {
    return "en-US";
  }
}

function language(locale: string) {
  return locale.toLowerCase().split(/[-_]/)[0] ?? "en";
}

function region(locale: string) {
  const subtags = locale.split(/[-_]/).slice(1);
  const found = subtags.find((tag) => /^[A-Za-z]{2}$|^\d{3}$/.test(tag));
  return (found ?? defaultRegions[language(locale)] ?? "US").toUpperCase();
}

/** The first day of the week for a locale: `Intl.Locale` week info when present, else CLDR regions. */
export function weekStartFor(locale: string): Weekday {
  try {
    const IntlLocale = (Intl as unknown as { Locale?: new (tag: string) => object }).Locale;
    if (IntlLocale) {
      const instance = new IntlLocale(locale) as {
        getWeekInfo?: () => { firstDay?: number };
        weekInfo?: { firstDay?: number };
      };
      const firstDay = instance.getWeekInfo?.().firstDay ?? instance.weekInfo?.firstDay;
      if (typeof firstDay === "number" && firstDay >= 1 && firstDay <= 7) return (firstDay % 7) as Weekday;
    }
  } catch {
    // Fall through to the region table.
  }
  const code = region(locale);
  if (sundayRegions.has(code)) return 0;
  if (saturdayRegions.has(code)) return 6;
  return 1;
}

/** Formats a civil date at noon UTC with the given fields, or `undefined` when Intl cannot. */
export function formatField(
  locale: string,
  date: CivilDate,
  options: Intl.DateTimeFormatOptions,
): string | undefined {
  if (!hasIntl()) return undefined;
  try {
    const { year, month, day } = parts(date);
    const instant = new Date(0);
    instant.setUTCFullYear(year, month - 1, day);
    instant.setUTCHours(12, 0, 0, 0);
    const text = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC", calendar: "gregory" }).format(instant);
    return typeof text === "string" && text.trim().length > 0 ? text.trim() : undefined;
  } catch {
    return undefined;
  }
}

/** A name has at least one letter; "8月" counts, "8" or "08" does not. */
const isName = (text: string | undefined): text is string => !!text && /[^\d\s.,:/\-]/.test(text);
/** Alphabetic scripts, where a word boundary matters; CJK names sit next to other characters. */
// Plain ranges instead of Unicode property escapes, which older Hermes builds reject.
const letter = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;

/** A reference week: 2023-01-01 was a Sunday. */
const referenceSunday = "2023-01-01" as CivilDate;

function names(locale: string, count: number, at: (index: number) => CivilDate, options: Intl.DateTimeFormatOptions) {
  const values: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const text = formatField(locale, at(index), options);
    if (!isName(text)) return undefined;
    values.push(text);
  }
  return values;
}

const monthDate = (index: number) => `2023-${String(index + 1).padStart(2, "0")}-15` as CivilDate;

/** Turns a formatted sample into a pattern, or `undefined` when a field cannot be found exactly once. */
function patternFrom(sample: string | undefined, fields: [string, string][]) {
  if (!sample) return undefined;
  let pattern = sample;
  for (const [value, token] of fields) {
    const at = pattern.indexOf(value);
    if (at < 0 || pattern.indexOf(value, at + value.length) >= 0) return undefined;
    // "Sep" must not match inside "Sept.": a name ends where letters end.
    if (letter.test(pattern.charAt(at + value.length)) || letter.test(pattern.charAt(at - 1))) return undefined;
    pattern = pattern.slice(0, at) + token + pattern.slice(at + value.length);
  }
  return pattern.replace(/ | /g, " ");
}

const cache = new Map<string, CalendarLocale>();

/**
 * Names and patterns for `locale` (the runtime locale when omitted). `firstWeekday` overrides the
 * locale's week start.
 */
export function resolveCalendarLocale(locale?: string, firstWeekday?: Weekday): CalendarLocale {
  const tag = locale ?? runtimeLocale();
  const key = `${tag}|${firstWeekday ?? ""}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const fallback = fallbackTables[language(tag)] ?? fallbackTables.en!;
  const weekday = (index: number) => addDays(referenceSunday, index);
  const weekdaysLong = names(tag, 7, weekday, { weekday: "long" }) ?? fallback.weekdaysLong;
  const monthsLong = names(tag, 12, monthDate, { month: "long" }) ?? fallback.monthsLong;
  const monthsShort = names(tag, 12, monthDate, { month: "short" }) ?? fallback.monthsShort;
  // 2026-09-15 is a Tuesday; 15 and 2026 appear once in each sample.
  const sampleDay = "2026-09-15" as CivilDate;
  const longMonth = monthsLong[8]!;
  const monthTitlePattern =
    patternFrom(formatField(tag, sampleDay, { month: "long", year: "numeric" }), [[longMonth, "{month}"], ["2026", "{year}"]])
    ?? fallback.monthTitlePattern;
  const dayLabelPattern =
    patternFrom(
      formatField(tag, sampleDay, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      [[weekdaysLong[2]!, "{weekday}"], [longMonth, "{month}"], ["2026", "{year}"], ["15", "{day}"]],
    ) ?? fallback.dayLabelPattern;
  const shortDatePattern =
    patternFrom(formatField(tag, sampleDay, { month: "short", day: "numeric" }), [[monthsShort[8]!, "{month}"], ["15", "{day}"]])
    ?? fallback.shortDatePattern;
  const resolved: CalendarLocale = {
    locale: tag,
    firstWeekday: firstWeekday ?? weekStartFor(tag),
    weekdaysNarrow: names(tag, 7, weekday, { weekday: "narrow" }) ?? fallback.weekdaysNarrow,
    weekdaysShort: names(tag, 7, weekday, { weekday: "short" }) ?? fallback.weekdaysShort,
    weekdaysLong,
    monthsLong,
    monthsShort,
    monthTitlePattern,
    dayLabelPattern,
    shortDatePattern,
  };
  cache.set(key, resolved);
  return resolved;
}

export function fillPattern(pattern: string, fields: Record<string, string>) {
  return pattern.replace(/\{(\w+)\}/g, (match, name: string) => fields[name] ?? match);
}

export function formatMonthTitle(names: CalendarLocale, year: number, month: number) {
  return fillPattern(names.monthTitlePattern, { month: names.monthsLong[month - 1]!, year: String(year) });
}

/** "Tuesday, September 15, 2026" in the locale's order. */
export function formatDayLabel(names: CalendarLocale, date: CivilDate, weekdayIndex: number) {
  const { year, month, day } = parts(date);
  return fillPattern(names.dayLabelPattern, {
    weekday: names.weekdaysLong[weekdayIndex]!,
    month: names.monthsLong[month - 1]!,
    day: String(day),
    year: String(year),
  });
}

/** "Sep 15" in the locale's order. */
export function formatShortDate(names: CalendarLocale, date: CivilDate) {
  const { month, day } = parts(date);
  return fillPattern(names.shortDatePattern, { month: names.monthsShort[month - 1]!, day: String(day) });
}
