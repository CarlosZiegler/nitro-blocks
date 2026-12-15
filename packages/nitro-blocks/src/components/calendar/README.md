# Calendar

Calendar shows months in place and selects one day, several days or a range. One engine drives every layout: a paged month with horizontal swipes, a vertical list of months with a pinned weekday row, and a one-week strip. Days can carry a subtitle such as a price, event dots, a disabled state or a struck-through unavailable state. For a field that opens a calendar sheet, use DateRangePicker; for one day in a system picker, use DatePicker.

## Anatomy

```tsx
import { Calendar } from "nitro-blocks/calendar";

<Calendar.Root mode="range" label="Stay" startLabel="Check-in" endLabel="Check-out"
  previousLabel="Previous month" nextLabel="Next month" clearLabel="Clear" confirmLabel="Save">
  <Calendar.Header>
    <Calendar.HeaderItem edge="start" />
    <Calendar.HeaderItem edge="end" />
  </Calendar.Header>
  <Calendar.Navigation>
    <Calendar.Title />
  </Calendar.Navigation>
  <Calendar.Presets />
  <Calendar.Grid />
  <Calendar.Flexibility />
  <Calendar.Summary />
  <Calendar.Footer>
    <Calendar.Clear />
    <Calendar.Confirm />
  </Calendar.Footer>
</Calendar.Root>;
```

| Part | Description |
| --- | --- |
| Root | Owns the value, the visible page, the rules and the localized names. |
| Header | The range's two ends side by side, such as "Check-in → Check-out". Range mode only. |
| HeaderItem | One end: its label and day, or the placeholder. The end being chosen next is outlined. |
| Navigation | The month title with previous and next buttons. Renders only with `previousLabel` and `nextLabel`. |
| Title | The visible month's localized name, a heading. |
| Grid | The native grid: days, selection, band, paging, VoiceOver grid and keyboard. |
| Presets | Quick picks such as "Today" or "This weekend", as chips. |
| Flexibility | How flexible the dates are, such as "Exact dates" or "± 2 days", as chips. |
| Summary | The selection as text, such as "Sep 4 – 6 · 2 nights". |
| Footer | A row for Clear and Confirm. |
| Clear | Clears the selection. Renders only with `clearLabel`. |
| Confirm | Calls `onConfirm` with the value. Renders only with `confirmLabel`, followed by the nights when `formatNights` is given ("Save · 3 nights"); disabled while a range has no end. |
| Sheet | Presents its children in a native bottom sheet. |

With no children, Root renders the Header (range), the Navigation (when labeled), the Presets, the Grid, the Flexibility chips and a Footer when `clearLabel` or `confirmLabel` is given.

## Usage

```tsx
import { useState } from "react";
import { Calendar, type CivilDate } from "nitro-blocks/calendar";

export function MeetingDay() {
  const [day, setDay] = useState<CivilDate | null>(null);
  return <Calendar.Root label="Meeting day" value={day} onValueChange={setDay}
    previousLabel="Previous month" nextLabel="Next month" todayLabel="Today" />;
}
```

A stay with nightly prices, booked nights, quick picks and flexibility, in a bottom sheet:

```tsx
import { useState } from "react";
import { Calendar, presetRanges, type CivilDate, type DateRange } from "nitro-blocks/calendar";

const booked = new Set(["2026-09-12", "2026-09-13"]);
const price = (day: CivilDate) => (Number(day.slice(8)) % 7 === 3 ? 122 : 148);

export function StayDates({ today }: { today: CivilDate }) {
  const [open, setOpen] = useState(false);
  const [stay, setStay] = useState<DateRange | null>(null);
  return (
    <Calendar.Sheet open={open} label="Choose dates" onDismiss={() => setOpen(false)}>
      <Calendar.Root mode="range" layout="months" label="Choose dates" value={stay} onValueChange={setStay}
        onConfirm={() => setOpen(false)} startLabel="Check-in" endLabel="Check-out"
        minimum={today} minNights={2} isDateUnavailable={(day) => booked.has(day)}
        getDayContent={(day) => ({ subtitle: `€${price(day)}`, subtitleTone: price(day) < 130 ? "success" : "muted" })}
        presets={[{ id: "weekend", label: "This weekend", range: presetRanges.thisWeekend() }]}
        flexibilityOptions={[{ id: "exact", label: "Exact dates", days: 0 }, { id: "2", label: "± 2 days", days: 2 }]}
        formatNights={(nights) => (nights === 1 ? "1 night" : `${nights} nights`)}
        clearLabel="Clear" confirmLabel="Save" />
    </Calendar.Sheet>
  );
}
```

Dates are `CivilDate` strings (`YYYY-MM-DD`) with no time zone; `civilDate("2026-09-04")` checks one, and `addDays`, `daysBetween`, `weekdayOf`, `monthGrid` and the other helpers do integer calendar math without `Date`.

## Variants and sizes

`layout` picks the variant:

| Layout | Shows |
| --- | --- |
| `paged` (default) | One month at a time. Swipe, the navigation buttons or the controller page it with a horizontal slide. Six rows always, so the height never jumps. |
| `months` | A vertical list of months that recycles as it scrolls, with the weekday row pinned on top. It fills the height its layout gives it. |
| `week` | One week, paged by week. Pair it with prices for a compact schedule. |

`mode` is `single` (default), `multiple` or `range`. `size` is `regular` (default) or `compact` and reaches the style resolvers.

## States

- **Today** has a ring in the accent color and is spoken with `todayLabel`.
- **Disabled** days (outside `minimum`/`maximum`, `disabledDates`, `isDateDisabled`, `disabledWeekdays`) are dimmed and cannot be chosen.
- **Unavailable** days (`unavailableDates`, `isDateUnavailable`) are struck through, spoken with `unavailableLabel`, and a range never spans them.
- **Choosing the end** of a range dims the days that cannot end it: before `minNights`, after `maxNights` or past the next unavailable day. A tap there starts a new range; a tap before the minimum stay is refused and `minNightsMessage` is announced.
- **Disabled** calendars ignore taps and actions.

## Controlled

```tsx
import { useState } from "react";
import { Calendar, type DateRange } from "nitro-blocks/calendar";

export function Period() {
  const [range, setRange] = useState<DateRange | null>(null);
  return <Calendar.Root mode="range" label="Period" startLabel="From" endLabel="To" minNights={0}
    value={range} onValueChange={setRange} />;
}
```

A range value is `{ start, end }`; `end` is `null` after the first tap and set by the second, so the owner sees both steps. Multiple mode keeps its days sorted. `details.preventDefault()` declines a change. The page on screen is `visibleDate`/`defaultVisibleDate` with `onVisibleDateChange`.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | The grid's spoken name. |
| mode | `"single" \| "multiple" \| "range"` | `"single"` | Selection mode. |
| value / defaultValue | `CivilDate \| null`, `readonly CivilDate[]` or `DateRange \| null` | empty | Controlled or initial value for the mode. |
| onValueChange | `(value, details: ActionDetails) => void` | — | Each change, with its source. |
| onConfirm | `(value, details: ActionDetails) => void` | — | Calendar.Confirm and the `confirm` action. |
| layout | `CalendarLayout` | `"paged"` | `paged`, `months` or `week`. |
| size | `CalendarSize` | `"regular"` | Passed to style resolvers. |
| disabled | boolean | false | Blocks every change. |
| locale | string | runtime locale | Names, week start and summaries. |
| firstWeekday | `Weekday` | locale's | 0 is Sunday. |
| today | CivilDate | device's day | The day with the ring. |
| visibleDate / defaultVisibleDate | CivilDate | selection or today | A day of the page on screen. |
| onVisibleDateChange | `(firstDay: CivilDate, details: ActionDetails) => void` | — | The page settled. |
| minimum / maximum | CivilDate | — | Inclusive bounds. |
| disabledDates, isDateDisabled | `readonly CivilDate[]`, `(date) => boolean` | — | Dimmed days. |
| unavailableDates, isDateUnavailable | `readonly CivilDate[]`, `(date) => boolean` | — | Struck-through days. |
| disabledWeekdays | `readonly Weekday[]` | — | Weekdays that cannot be chosen. |
| maxSelections | number | — | Multiple mode limit. |
| startLabel / endLabel | string | required in range mode | Names of the ends, shown and spoken. |
| startPlaceholder / endPlaceholder | string | — | Header text before an end is chosen. |
| minNights / maxNights | number | 1 / — | Range length limits in nights. 0 allows one day. |
| formatNights | `(nights: number) => string` | — | "2 nights" in the summary and announcements. |
| getDayContent | `(date: CivilDate) => DayContent \| undefined` | — | Subtitle, tone, dots and extra spoken words per day. |
| showsSubtitles | boolean | `true` with getDayContent | Reserves a subtitle line in every row. |
| presets | `readonly CalendarPreset[]` | — | Quick picks. In multiple mode, presets spanning more than 400 days are disabled and `applyPreset` returns `refused`. |
| flexibilityOptions | `readonly FlexibilityOption[]` | — | Flexibility chips. |
| flexibility / defaultFlexibility | string | first option | Selected flexibility id. |
| onFlexibilityChange | `(id: string, details: ActionDetails) => void` | — | Flexibility changed. |
| todayLabel, selectedLabel, inRangeLabel, unavailableLabel | string | — | Spoken after a day's date. |
| previousLabel / nextLabel | string | — | Page buttons; Navigation renders with both. |
| clearLabel / confirmLabel | string | — | Footer buttons. |
| minNightsMessage | string | — | Announced when a stay is too short. |
| styles | `CalendarStyles` | — | Per-part styles. |
| api | `Controller<CalendarActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | default anatomy | Custom anatomy. |

### HeaderItem

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| edge | `"start" \| "end"` | required | Which end it shows. |
| part | `CalendarPart` | `headerItem` | Style part to resolve. |

### Header, Navigation, Footer

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `CalendarPart` | component part | Style part to resolve. |
| children | ReactNode | default content | Custom content. |

### Title, Summary, Clear, Confirm

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `CalendarPart` | component part | Style part to resolve. |
| children | string | generated text or Root label | Override the text. |

### Grid, Presets, Flexibility

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `CalendarPart` | component part | Style part to resolve. |

### Sheet

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| open | boolean | required | Presents the sheet. |
| label | string | required | The sheet's spoken name. |
| onDismiss | `() => void` | — | Swipe, backdrop or Escape. |
| dismissible | boolean | true | Allows those dismissals. |
| heightFraction | number | 0.9 | Share of the screen height. |
| returnFocus | View | — | Focus target after closing. |
| children | ReactNode | — | The sheet's content. |

## Controller API

```tsx
import { useState } from "react";
import { Calendar, calendarPrimitive } from "nitro-blocks/calendar";

export function Schedule() {
  const [api] = useState(calendarPrimitive.createApi);
  return <Calendar.Root label="Schedule" api={api} />;
}
```

| Action | Signature | Result |
| --- | --- | --- |
| select | `(date: CivilDate, source?: ActionSource) => Promise<ChangeStatus>` | Applies a tap through the rules. |
| setValue | `(value: CalendarValue, source?: ActionSource) => Promise<ChangeStatus>` | Replaces the value if the rules allow it and shows it. |
| clear | `(source?: ActionSource) => Promise<ChangeStatus>` | Clears the value. |
| showDate | `(date: CivilDate, source?: ActionSource) => ActionStatus` | Pages or scrolls to the date's page. |
| nextPage / previousPage | `(source?: ActionSource) => ActionStatus` | Next or previous month or week; `refused` past the bounds. |
| applyPreset | `(id: string, source?: ActionSource) => Promise<ChangeStatus>` | Applies a preset and shows it. |
| setFlexibility | `(id: string, source?: ActionSource) => ActionStatus` | Selects a flexibility option. |
| confirm | `(source?: ActionSource) => ActionStatus` | Calls `onConfirm`. |

`selectDay`, `compileRules`, `nightsIn`, `formatRangeSummary`, `presetRanges`, `resolveCalendarLocale` and `weekStartFor` are the same pure engine and locale functions, for tests and custom parts. `calendarValueText` turns a value into the string agents read.

## Styles

```tsx
import { Calendar } from "nitro-blocks/calendar";

<Calendar.Root label="Dates" styles={{
  headerItem: ({ tokens, state }) => ({ style: { cornerRadius: tokens.radius.card, opacity: state.disabled ? 0.5 : 1 } }),
  grid: ({ variant }) => ({ layout: variant === "months" ? { flex: 1 } : {} }),
}} />;
```

The variant is the layout. Resolvers receive `mode`, `layout`, `disabled`, `visibleDate`, `today`, `choosingEnd`, `nights`, `hasValue` and `flexibility`. The grid draws with the theme: `accent` endpoints with `accentForeground` text, an `accentSoft` band with `accentSoftForeground` text, `muted` weekdays and `accent` for today. Custom parts resolve their styles with `useCalendarPart(props, "summary")`.

## Motion

A new endpoint scales in from 60 % with the theme's snappy spring and fades in; a removed one fades and shrinks faster than it arrived. The range band grows from the start toward the end, row by row and across months, on its own spring; moving only the end extends or shrinks it from where it is. A selection that changes mid-flight retargets the running spring instead of restarting it. Paging slides horizontally and follows the finger. With Reduce Motion, endpoints and the band cross-fade at once and programmatic paging jumps. A day chosen by touch plays a selection tick.

## Accessibility

The grid is a VoiceOver data table and a TalkBack collection: each day is a button in its row and column, spoken as the full date followed by today, check-in or check-out (`startLabel`/`endLabel`), in-range, selected, unavailable and the day's extra words such as a price. Disabled days are dimmed for assistive technologies too. The month title is a heading. A completed range is announced with its summary and nights. With a hardware keyboard, the arrow keys move a focus ring, Return or Space chooses, and Page Up or Page Down change the page. Text follows Dynamic Type and the font scale, up to 160 % in the grid, and the layout mirrors in right-to-left languages.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| select | YYYY-MM-DD | Same rules as a tap. |
| setValue | string or null | A day, days joined by commas, or `start/end` for a range. |
| clear | None | Clears the value. |
| showDate | YYYY-MM-DD | Pages to the date. |
| nextPage / previousPage | None | Pages the grid. |
| applyPreset | preset id | Registered when presets exist; listed in `options`. |
| setFlexibility | option id | Registered when flexibility options exist. |
| confirm | None | Registered with `onConfirm`. |

The control's role is `grid`, its value the agent string above and its text the summary.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | `UICollectionView` pages drawn with Core Graphics, selection in Core Animation layers, `UISheetPresentationController` for the sheet. | `RecyclerView` pages drawn on a Canvas with `ExploreByTouchHelper`, Material `BottomSheetDialog` for the sheet. |
| Verification | Unit tests, compiled render tests and the iOS harness. | Compiled with Gradle and smoke-tested on an emulator; TalkBack and hardware keyboards still need device verification. |
