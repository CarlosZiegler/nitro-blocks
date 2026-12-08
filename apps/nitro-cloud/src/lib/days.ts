/**
 * Dashboard windows are UTC calendar days: "last 7 days" is today (still filling up) and the six
 * days before it. Device timestamps (`started_at`, `occurred_at`) and build times are UTC ISO strings.
 */

const DAY_MS = 86_400_000;

/** Start of the UTC day that contains `now`, in milliseconds. */
function startOfUtcDay(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/** The last `days` UTC days, oldest first, as `YYYY-MM-DD`, ending today. */
export function dayRange(days: number, now = Date.now()): string[] {
  const today = startOfUtcDay(now);
  return Array.from({ length: days }, (_, index) => new Date(today - (days - 1 - index) * DAY_MS).toISOString().slice(0, 10));
}

/** First instant of a `days`-day window that ends now, as an ISO timestamp. */
export function windowStart(days: number, now = Date.now()): string {
  return new Date(startOfUtcDay(now) - (days - 1) * DAY_MS).toISOString();
}

/** True when the ISO timestamp falls inside the `days`-day window that ends at `now`. */
export function inWindow(value: string, days: number, now = Date.now()): boolean {
  return value >= windowStart(days, now) && Date.parse(value) <= now + 60 * 60 * 1000;
}
