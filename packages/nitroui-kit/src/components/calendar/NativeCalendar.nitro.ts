import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeCalendar";

/**
 * The native month grid behind Calendar and DateRangePicker. JavaScript owns the selection engine,
 * the rules and the localized names; the host lays out days, recycles months, pages, draws the
 * selection and animates it, and exposes the grid to VoiceOver, TalkBack and hardware keyboards.
 *
 * Dates are `YYYY-MM-DD`. Weekdays are 0 (Sunday) to 6. Colors are processed RGBA numbers.
 *
 * Layout, identical on both platforms (points/dp, `scale` is the Dynamic Type or font-scale factor
 * of the body text, clamped to 1…1.6):
 * - a column is `width / 7`; a day row is `46 × scale`, plus `14 × scale` when `showsSubtitles`;
 * - the weekday row is `28 × scale`; a month title is `44 × scale`;
 * - `week` is the weekday row plus one day row; `paged` is a title, the weekday row and six day
 *   rows; `months` fills the height its layout gives it and keeps the weekday row pinned on top.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeCalendar" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeCalendar" } })
export declare class NativeCalendar extends View {
  public constructor();

  /** `months` (vertical, recycled), `paged` (one month, horizontal paging) or `week` (a strip). */
  layoutMode: string;
  /** `single`, `multiple` or `range`. Only changes how the selection is drawn and spoken. */
  selectionMode: string;
  firstWeekday: number;
  today: string;
  minimum: string | undefined;
  maximum: string | undefined;
  disabledWeekdays: number[];

  /** A day of the page to show: its month (`months`, `paged`) or its week (`week`). */
  anchorDate: string;
  /** Moves each time JavaScript asks to show `anchorDate`. */
  anchorRevision: number;
  /** Slide or scroll to the new anchor instead of jumping. */
  animateAnchor: boolean;

  /** `single` and `multiple`. */
  selectedDates: string[];
  /** `range`. `rangeEnd` is undefined while the end is open. */
  rangeStart: string | undefined;
  rangeEnd: string | undefined;
  /** While the end is open: the days that can end the range. Days after `rangeStart` outside them are dimmed. */
  rangeEndFirst: string | undefined;
  rangeEndLast: string | undefined;

  /** Per-day content for the days near the visible ones (see `onVisibleRangeChange`). */
  markDates: string[];
  /** Bits: 1 disabled (dimmed), 2 unavailable (struck through). */
  markFlags: number[];
  markSubtitles: string[];
  markSubtitleColors: number[];
  /** Dots per marked day; the colors follow one after another in `markDotColors`. */
  markDotCounts: number[];
  markDotColors: number[];
  /** Spoken after the date, e.g. a price. */
  markAccessibility: string[];
  /** Moves whenever any mark array changed. */
  marksRevision: number;

  // Localized names, from Intl in JavaScript.
  /** Seven short names from Sunday, shown in the weekday row. */
  weekdaySymbols: string[];
  /** Seven full names from Sunday, for spoken labels. */
  weekdayNames: string[];
  /** Twelve month names from January. */
  monthNames: string[];
  /** `{month}` and `{year}`. */
  monthTitlePattern: string;
  /** `{weekday}`, `{day}`, `{month}` and `{year}`. */
  dayLabelPattern: string;
  /** The grid's spoken name. */
  label: string;
  todayLabel: string;
  selectedLabel: string;
  startLabel: string;
  endLabel: string;
  inRangeLabel: string;
  unavailableLabel: string;

  showsWeekdays: boolean;
  showsMonthTitles: boolean;
  /** Reserve a subtitle line in every row, so rows keep their height while marks load. */
  showsSubtitles: boolean;

  /** Body text size at the default text size; the host scales it with the person's setting. */
  fontSize: number;
  accentColor: number;
  accentForegroundColor: number;
  /** The band between the endpoints. */
  rangeColor: number;
  rangeForegroundColor: number;
  foregroundColor: number;
  mutedColor: number;
  todayColor: number;
  /** Behind the pinned weekday row. */
  surfaceColor: number;
  separatorColor: number;

  /** No springs or slides: changes cross-fade at once. */
  reducedMotion: boolean;
  /** Spring for endpoints and the range band, in seconds and damping ratio. */
  springDuration: number;
  springDamping: number;

  /**
   * A day was activated. `origin` is `touch`, `keyboard` or `accessibility`. The host does not
   * change its selection by itself: JavaScript applies the rules, plays the haptic and sends the
   * new selection back.
   */
  onSelectDay: ((date: string, origin: string) => void) | undefined;
  /** The first and last day the host may draw soon. Provide marks for them. */
  onVisibleRangeChange: ((first: string, last: string) => void) | undefined;
  /** The page settled after a swipe, scroll or keyboard move: its first day. */
  onPageChange: ((first: string) => void) | undefined;
}
