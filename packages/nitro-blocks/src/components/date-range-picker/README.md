# DateRangePicker

DateRangePicker selects a start and an end day. By default it is a field that opens a bottom sheet with a scrolling calendar, quick picks, the two ends in a header and Clear and Save buttons; inline, the calendar sits in place and commits as soon as a range is complete. It is a preset of Calendar in range mode, so the rules, motion and accessibility are the same. Use Calendar directly when the screen owns the layout.

## Anatomy

```tsx
import { DateRangePicker } from "nitro-blocks/date-range-picker";

<DateRangePicker.Root label="Trip dates" placeholder="Add dates" startLabel="Start date" endLabel="End date"
  confirmLabel="Save" cancelLabel="Close">
  <DateRangePicker.Label />
  <DateRangePicker.Trigger />
  <DateRangePicker.Value />
</DateRangePicker.Root>;
```

| Part | Description |
| --- | --- |
| Root | Owns the committed range, the sheet's draft and the sheet. |
| Label | Visible field name. |
| Trigger | The field: a calendar glyph and the range or placeholder. Opens the sheet. |
| Value | Text mirror of the range or placeholder. |

With no children, Root renders Label and Trigger, or Label and the calendar when `presentation="inline"`.

## Usage

```tsx
import { DateRangePicker, presetRanges } from "nitro-blocks/date-range-picker";

<DateRangePicker.Root label="Report period" placeholder="Choose a period" startLabel="From" endLabel="To"
  confirmLabel="Apply" cancelLabel="Close" clearLabel="Clear" minNights={0}
  presets={[
    { id: "last7", label: "Last 7 days", range: presetRanges.lastDays(7) },
    { id: "month", label: "This month", range: presetRanges.thisMonth() },
  ]} />;
```

## Variants and sizes

`presentation` is `sheet` (default) or `inline`. The sheet holds a vertical list of months that recycles as it scrolls; inline shows one month with previous and next buttons when `previousLabel` and `nextLabel` are given. `size` is `regular` (default) or `compact` and sets the field height.

## States

An empty range shows the placeholder. While the sheet is open the field shows a focus border. In the sheet, Save stays disabled until the range has an end, and dismissing the sheet discards the draft. Disabled pickers do not open. Unavailable days are struck through and a range never spans them; `minNights` and `maxNights` limit its length.

## Controlled

```tsx
import { useState } from "react";
import { DateRangePicker, type CompleteDateRange } from "nitro-blocks/date-range-picker";

export function Trip() {
  const [range, setRange] = useState<CompleteDateRange | null>(null);
  return <DateRangePicker.Root label="Trip" placeholder="Add dates" startLabel="Depart" endLabel="Return"
    confirmLabel="Save" cancelLabel="Close" value={range} onValueChange={setRange} />;
}
```

The value is a `CompleteDateRange` (`{ start, end }`, both days) or `null`. A lone start stays in the draft. `isCompleteRange(input)` checks a value. `details.preventDefault()` declines a commit and keeps the sheet open.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Field name, sheet title and spoken name. |
| placeholder | string | required | Field text before a range is chosen. |
| startLabel / endLabel | string | required | Names of the ends. |
| confirmLabel | string | required | The sheet's commit button. |
| cancelLabel | string | required | The sheet's close button. |
| clearLabel | string | — | The sheet's clear button. |
| hint | string | — | Spoken help for the field. |
| presentation | `DateRangePickerPresentation` | `"sheet"` | `sheet` or `inline`. |
| value / defaultValue | `CompleteDateRange \| null` | null | Controlled or initial range. |
| onValueChange | `(value: CompleteDateRange \| null, details: ActionDetails) => void` | — | Commit callback with its source. |
| disabled | boolean | false | Prevents opening and committing. |
| minimum / maximum | CivilDate | — | Inclusive bounds. |
| disabledDates, isDateDisabled, unavailableDates, isDateUnavailable, disabledWeekdays | see Calendar | — | Day rules. |
| minNights / maxNights | number | 1 / — | Range length limits. 0 allows one day. |
| presets | `readonly CalendarPreset[]` | — | Quick picks. |
| formatNights | `(nights: number) => string` | — | Shown in the field and summary. |
| getDayContent | `(date: CivilDate) => DayContent \| undefined` | — | Prices, dots and spoken extras. |
| locale | string | runtime locale | Names and week start. |
| firstWeekday | `Weekday` | locale's | 0 is Sunday. |
| today | CivilDate | device's day | The day with the ring. |
| startPlaceholder / endPlaceholder | string | — | Header text before an end is chosen. |
| todayLabel, inRangeLabel, unavailableLabel | string | — | Spoken after a day's date. |
| minNightsMessage | string | — | Announced when a range is too short. |
| previousLabel / nextLabel | string | — | Page buttons of the inline calendar. |
| size | `DateRangePickerSize` | `"regular"` | Field height. |
| styles | `DateRangePickerStyles` | — | Per-part styles. |
| api | `Controller<DateRangePickerActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | default anatomy | Custom anatomy. |

### Trigger

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `DateRangePickerPart` | `trigger` | Style part to resolve. |

### Label, Value

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `DateRangePickerPart` | component part | Style part to resolve. |
| children | string | label or range text | Override the text. |

## Controller API

```tsx
import { useState } from "react";
import { DateRangePicker, dateRangePickerPrimitive } from "nitro-blocks/date-range-picker";

export function Stay() {
  const [api] = useState(dateRangePickerPrimitive.createApi);
  return <DateRangePicker.Root api={api} label="Stay" placeholder="Add dates" startLabel="Check-in"
    endLabel="Check-out" confirmLabel="Save" cancelLabel="Close" />;
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ActionStatus` | Opens the sheet with the committed range as the draft. |
| setRange | `(range: CompleteDateRange \| null, source?: ActionSource) => Promise<ActionStatus>` | Sets the draft; inline pickers commit. |
| confirm | `(source?: ActionSource) => Promise<ActionStatus>` | Commits the draft and closes the sheet. |
| cancel | `(source?: ActionSource) => ActionStatus` | Discards the draft and closes. |

## Styles

```tsx
import { DateRangePicker } from "nitro-blocks/date-range-picker";

<DateRangePicker.Root label="Trip" placeholder="Add dates" startLabel="Depart" endLabel="Return"
  confirmLabel="Save" cancelLabel="Close"
  styles={{ trigger: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.card } }) }} />;
```

Resolvers receive the presentation as the variant and the `open`, `disabled`, `presentation`, `value` and `draft` state fields. Parts: `root`, `label`, `trigger`, `value` and `sheetTitle`. Custom parts resolve their styles with `useDateRangePickerPart(props, "label")`. The calendar inside follows the Calendar styles of the theme.

## Accessibility

The field is a button that reads the label, the range with its nights and the hint. The sheet is modal, named by `label`, and returns focus to the field when it closes; Escape and the VoiceOver escape gesture close it. The calendar is the Calendar grid: each day is spoken with its date and its role, such as check-in, check-out or in range, and a completed range is announced.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Field control (`button`). Opens the sheet. |
| setRange | `start/end` string or null | Sheet control (`dialog`), and the inline control. Same rules as the calendar. |
| confirm | None | Sheet control. Commits the draft. |
| cancel | None | Sheet control. Closes without committing. |

The calendar inside registers as its own `grid` control (`agentId:calendar`) with `select`, `applyPreset` and the other Calendar actions.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | `UISheetPresentationController` with the content-height detent, the Calendar grid inside. | Material `BottomSheetDialog`, the Calendar grid inside. |
| Verification | Compiled render tests and the iOS harness. | Compiled with Gradle and smoke-tested on an emulator; TalkBack still needs device verification. |
