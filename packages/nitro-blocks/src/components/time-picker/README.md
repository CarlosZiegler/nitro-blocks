# TimePicker

TimePicker edits a wall-clock time with no date or time zone, such as an alarm, opening hours or a reminder. It wraps the system control: `UIDatePicker` on iOS and the Material 3 time picker, with its dial and keyboard input, on Android. The field variant matches DatePicker; the other variants embed the control. Use DatePicker for a day and Calendar for days in place.

## Anatomy

```tsx
import { TimePicker } from "nitro-blocks/time-picker";

<TimePicker.Root label="Start time" placeholder="Choose a time" confirmLabel="Done" cancelLabel="Cancel">
  <TimePicker.Label />
  <TimePicker.Trigger />
  <TimePicker.Value />
</TimePicker.Root>;
```

| Part | Description |
| --- | --- |
| Root | Owns the committed time and, for the field, the pending draft. |
| Label | Visible field name. |
| Trigger | The native field button with a clock glyph on iOS. `field` variant. |
| Picker | The embedded native control. `compact`, `wheels` and `inline` variants. |
| Value | Text mirror of the time or placeholder. |

## Usage

```tsx
import { TimePicker, civilTime } from "nitro-blocks/time-picker";

<TimePicker.Root label="Pickup" placeholder="Choose a time" confirmLabel="Done" cancelLabel="Cancel"
  minuteInterval={15} minimum={civilTime("08:00")} maximum={civilTime("18:00")} />;
```

`civilTime("HH:mm")` or `civilTime("HH:mm:ss")` returns a `CivilTime` and throws a `RangeError` for anything else; `isCivilTime(input)` checks without throwing. `snapToInterval`, `clampTime`, `formatTime` and `hourCycleFor` are the helpers the family uses.

## Variants and sizes

| Variant | iOS | Android |
| --- | --- | --- |
| `field` (default) | A field that presents wheels in a card with Done and Cancel. | A field that presents the Material 3 time picker (dial, keyboard input toggle). |
| `compact` | The system compact control; its own popover edits the time. | A compact button that presents the Material 3 time picker. |
| `wheels` | Embedded wheels. | Embedded wheels. |
| `inline` | The embedded inline `UIDatePicker`. | The embedded Material clock dial. |

`seconds` adds a seconds wheel and makes the value `HH:mm:ss`; neither system control edits seconds, so both platforms then show hour, minute and second wheels. `hourCycle` is `h12` or `h23` and defaults to the locale's clock. `minuteInterval` is 1, 2, 3, 4, 5, 6, 10, 12, 15, 20 or 30 (`minuteIntervals`). `size` is `regular` (default) or `compact` and sets the field height.

The picker accepts times that satisfy both the minute interval and the inclusive bounds. With a 15-minute interval and a minimum of `08:07`, the first choice is `08:15`. When the bounds exclude every choice, the control is disabled and a field’s `open()` returns `refused`.

## States

An empty field shows the placeholder. Minimum and maximum are inclusive; times outside are clamped. While the field's picker is open it shows a focus border. Disabled pickers neither open nor change.

## Controlled

```tsx
import { useState } from "react";
import { TimePicker, type CivilTime } from "nitro-blocks/time-picker";

export function Alarm() {
  const [time, setTime] = useState<CivilTime | null>(null);
  return <TimePicker.Root label="Alarm" placeholder="Off" confirmLabel="Done" cancelLabel="Cancel"
    value={time} onValueChange={setTime} />;
}
```

The field keeps its draft private until Done; a veto or an unchanged controlled value keeps the picker open. The other variants commit each change the person makes.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Visible and spoken name. |
| placeholder | string | required | Text before a time is chosen. |
| confirmLabel / cancelLabel | string | required | The presented picker's actions. |
| hint | string | — | Spoken help. |
| variant | `TimePickerVariant` | `"field"` | `field`, `compact`, `wheels` or `inline`. |
| value / defaultValue | `CivilTime \| null` | null | Controlled or initial time. |
| onValueChange | `(value: CivilTime \| null, details: ActionDetails) => void` | — | Commit callback with its source. |
| minimum / maximum | CivilTime | — | Inclusive bounds. |
| minuteInterval | `MinuteInterval` | 1 | Minutes between choices. |
| seconds | boolean | false | Edit seconds too. |
| hourCycle | `HourCycle` | locale's | `h12` or `h23`. |
| locale | string | runtime locale | Formatting and AM/PM names. |
| inputMode | `"dial" \| "keyboard"` | `"dial"` | Android Material picker's first input. |
| hourLabel / minuteLabel / secondLabel | string | label | Spoken names of the wheels. |
| disabled | boolean | false | Prevents changes. |
| size | `TimePickerSize` | `"regular"` | Field height. |
| styles | `TimePickerStyles` | — | Per-part styles. |
| api | `Controller<TimePickerActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | default anatomy | Custom anatomy. |

### Trigger, Picker

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `TimePickerPart` | component part | Style part to resolve. |

### Label, Value

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | `TimePickerPart` | component part | Style part to resolve. |
| children | string | matching Root text | Override the text. |

## Controller API

```tsx
import { useState } from "react";
import { TimePicker, timePickerPrimitive } from "nitro-blocks/time-picker";

export function Reminder() {
  const [api] = useState(timePickerPrimitive.createApi);
  return <TimePicker.Root api={api} label="Reminder" placeholder="Choose" confirmLabel="Done" cancelLabel="Cancel" />;
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ActionStatus` | Presents the field's picker at the value, or now on the interval inside the bounds. |
| setTime | `(time: CivilTime, source?: ActionSource) => Promise<ActionStatus>` | Sets the field's draft or commits an embedded time; `refused` off the interval or outside the bounds. |
| confirm | `(source?: ActionSource) => Promise<ActionStatus>` | Commits the draft and closes. |
| cancel | `(source?: ActionSource) => ActionStatus` | Discards the draft and closes. |

## Styles

```tsx
import { TimePicker } from "nitro-blocks/time-picker";

<TimePicker.Root label="Start" placeholder="Choose" confirmLabel="Done" cancelLabel="Cancel"
  styles={{ trigger: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.card } }) }} />;
```

Resolvers receive the variant and the `open`, `disabled`, `variant`, `value` and `draft` state fields. Custom parts resolve their styles with `useTimePickerPart(props, "label")`.

## Accessibility

The field is a native button with the label, the formatted time and the hint. The presented picker is modal with accessible Done and Cancel and returns focus to the field. Embedded controls are the system's adjustable elements; the seconds wheels speak `hourLabel`, `minuteLabel` and `secondLabel`. Text follows Dynamic Type and the font scale.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Field control (`button`). |
| setTime | HH:mm or HH:mm:ss | Presented field (`dialog`) or embedded control (`adjustable`). Must be on the interval and inside the bounds. |
| confirm | None | Presented field. |
| cancel | None | Presented field. |

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | `UIDatePicker` in time mode (wheels, compact or inline style) with the requested hour cycle and minute interval; `UIPickerView` wheels for seconds. | Material 3 `MaterialTimePicker` (dial and keyboard input), `NumberPicker` wheels, the clock `TimePicker`. The Material picker has no minute interval: the chosen minute is snapped to it. |
| Verification | Unit tests, compiled render tests and the iOS harness. | Compiled with Gradle and smoke-tested on an emulator; TalkBack still needs device verification. |
