# PersistentSheet

PersistentSheet is a sheet that stays on screen over live content, like the list of places over a map. It rests at a few heights (a short peek, half and full by default), follows the finger, and settles on a spring at the detent the release points to. The content behind it stays visible and usable at the lower detents, and the sheet is part of the screen, so a tab bar below it stays in place.

Use [Sheet](/docs/components/sheet/) for a secondary task the person opens and closes. Use [Dialog](/docs/components/dialog/) for a short decision.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Usage

```tsx
import { View } from "nitro-ui-renderer";
import { PersistentSheet } from "nitro-blocks/persistent-sheet";

export function Places() {
  return (
    <PersistentSheet.Root
      label="Places"
      handleLabel="Sheet grabber"
      detentLabels={["Collapsed", "Half height", "Full height"]}
      expandLabel="Expand sheet"
      collapseLabel="Collapse sheet"
      defaultValue={1}
    >
      <View layout={{ flex: 1 }} style={{ background: "#dbeafe" }} />
      <PersistentSheet.Content>
        <PersistentSheet.Handle />
        <PersistentSheet.Title>Places nearby</PersistentSheet.Title>
      </PersistentSheet.Content>
    </PersistentSheet.Root>
  );
}
```

Root fills its parent (`flex: 1`). Give it the area between the navigation bar and the tab bar. The sheet stays within Root.

Place a NitroUI `List` inside Content with `layout={{ flex: 1 }}` to let vertical drags pass between the list and the sheet.

## Anatomy

| Part | Description |
| --- | --- |
| Root | Clips the screen area the sheet lives in and holds the detent value. Put the content behind the sheet first. |
| Content | The native sheet panel (`KitPersistentSheet`). It owns the drag, the scroll hand-off, snapping and the spring. |
| Handle | The grabber: one adjustable accessibility element. A tap moves up one detent, and from the top back to the lowest. |
| Title | Heading of the sheet. |
| Follow | Floating controls that ride up with the sheet's top edge and fade out between the two highest detents. |
| Scrim | Optional dimming layer that stays in place and fades in only between the two highest detents. A tap lowers the sheet. |

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Accessibility name of the sheet. |
| handleLabel | string | required | Accessibility name of the handle. |
| detentLabels | readonly string[] | required | Spoken name of each detent, one per snap point. |
| expandLabel | string | required | Name of the handle's action that moves to the highest detent. |
| collapseLabel | string | required | Name of the handle's action that moves to the lowest detent. |
| snapPoints | readonly PersistentSheetSnapPoint[] | 120 pt, 0.5, 1 | Resting heights, lowest first. |
| value / defaultValue | number | 0 | Controlled or initial detent index. |
| onValueChange | `(index: number, details: PersistentSheetChangeDetails) => void` | — | A move to another detent, with source and reason. |
| disabled | boolean | false | Stops the person's moves; commands still apply. |
| expandOnKeyboard | boolean | true | Move to the highest detent when a field inside the sheet gains focus. |
| onPositionChange | `(position: PersistentSheetPosition) => void` | — | Height and progress, at most once per frame. |
| layout | SharedViewProps["layout"] | — | Layout of the clipping container. |
| styles | PersistentSheetStyles | — | Part style resolvers. |
| api | `Controller<PersistentSheetActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | required | The content behind, followers, scrim and Content. |

### Content

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | PersistentSheetPart | content | Style part to resolve. |
| children | ReactNode | required | The sheet's content, usually Handle, Title and a List. |

### Handle

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | PersistentSheetPart | handle | Style part to resolve. |
| children | ReactNode | grabber bar | Replaces the drawn grabber. |

### Title

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | PersistentSheetPart | title | Style part to resolve. |
| children | string | required | Heading text. |

### Follow

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| side | "start" \| "end" | end | Edge it sits at; mirrored right to left. |
| part | PersistentSheetPart | follow | Style part to resolve. |
| children | ReactNode | required | The floating controls. |

### Scrim

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | PersistentSheetPart | scrim | Style part to resolve. |

## Variants and sizes

`snapPoints` lists the resting heights, lowest first. Each one is a fraction of Root's height (above zero, at most one) or `{ points }`, a fixed height. The default is `defaultPersistentSheetSnapPoints`: a 120 pt peek, half and full.

```tsx
import { PersistentSheet } from "nitro-blocks/persistent-sheet";

<PersistentSheet.Root
  label="Route"
  handleLabel="Sheet grabber"
  detentLabels={["Summary", "Steps"]}
  expandLabel="Show steps"
  collapseLabel="Show summary"
  snapPoints={[{ points: 96 }, 0.9]}
>
  <PersistentSheet.Content>
    <PersistentSheet.Handle />
  </PersistentSheet.Content>
</PersistentSheet.Root>;
```

Fractions must increase among themselves, and so must point heights. With a mix, the native sheet keeps the resolved heights increasing. `resolvePersistentSheetSnapPoints` validates a list and throws a `RangeError` for an empty, unordered or out-of-range one.

## States

- **Drag and fling.** The sheet follows the finger with resistance past either end. On release it projects the velocity ahead and picks the nearest detent. A fling faster than 400 points per second always moves at least one detent in its direction.
- **Scroll hand-off.** Below the highest detent every vertical drag moves the sheet, also one that starts on the list, and the list holds still. At the highest detent the list scrolls; pulling down from the list's top moves the sheet again, in the same gesture.
- **Content behind.** Touches above the sheet reach the content behind it at every detent. A Scrim, when present, takes touches only while it is visible.
- **Keyboard.** When a text field inside the sheet gains focus, the sheet moves to the highest detent and the list under the field keeps its last rows above the keyboard. Set `expandOnKeyboard={false}` to stay put.
- **Disabled.** `disabled` stops the drag, the handle, the scrim tap and escape. The controller and agent actions still move the sheet.
- **Reduced motion.** The sheet still follows the finger, but settles at once instead of on a spring. The scrim and the riding controls crossfade instead.

## Controlled

The value is the detent index, zero being the lowest. Use `value` with `onValueChange`, or `defaultValue`. `details.reason` says why: `drag`, `handle`, `scrim`, `keyboard`, `escape`, `accessibility` or `command` (the controller and agent). Declining with `details.preventDefault()`, or not updating `value`, returns the sheet to the committed detent.

```tsx
import { useState } from "react";
import { PersistentSheet } from "nitro-blocks/persistent-sheet";

export function ControlledPlaces() {
  const [index, setIndex] = useState(1);
  return (
    <PersistentSheet.Root
      label="Places"
      handleLabel="Sheet grabber"
      detentLabels={["Collapsed", "Half height", "Full height"]}
      expandLabel="Expand sheet"
      collapseLabel="Collapse sheet"
      value={index}
      onValueChange={(next, details) => {
        if (details.reason !== "scrim") setIndex(next);
      }}
    >
      <PersistentSheet.Content>
        <PersistentSheet.Handle />
      </PersistentSheet.Content>
    </PersistentSheet.Root>
  );
}
```

## Styles

```tsx
import { PersistentSheet } from "nitro-blocks/persistent-sheet";

<PersistentSheet.Root
  label="Places"
  handleLabel="Sheet grabber"
  detentLabels={["Collapsed", "Half height", "Full height"]}
  expandLabel="Expand sheet"
  collapseLabel="Collapse sheet"
  styles={{
    content: ({ tokens }) => ({ style: { background: tokens.colors.surface } }),
    scrim: ({ state }) => ({ style: { background: state.disabled ? "#00000033" : "#00000066" } }),
  }}
>
  <PersistentSheet.Scrim />
  <PersistentSheet.Content>
    <PersistentSheet.Handle />
  </PersistentSheet.Content>
</PersistentSheet.Root>;
```

Resolvers receive tokens, the `persistent` variant, `system` size, and the state fields `index`, `count`, `expanded` and `disabled`. Content draws `colors.overlay` with `radius.sheet` top corners and the overlay shadow; Scrim draws `colors.backdrop`. The native views own the opacity of Follow and Scrim and the position of Content and Follow, so leave `opacity` and translation out of those styles.

Custom parts inside `PersistentSheet.Root` resolve their styles with `usePersistentSheetPart(props, "title")`.

### Following the sheet

`PersistentSheet.Follow` moves its children with the sheet natively on every frame, with no JavaScript. Root lays it out at its bottom edge (plus `spacing.md`) at the `end` side; `side="start"` puts it at the other side. Right-to-left layouts mirror it. For anything else, `onPositionChange` reports `{ height, progress }` at most once per frame while the sheet moves (`progress` is 0 at the lowest detent and 1 at the highest).

## Controller API

Create a binding with `persistentSheetPrimitive.createApi()` and pass it to `PersistentSheet.Root` as `api`.

| Action | Signature | Result |
| --- | --- | --- |
| snapTo | `(index: number, source?: ActionSource) => ChangeStatus` | Moves to a detent; `refused` outside the snap points. |
| expand | `(source?: ActionSource) => ChangeStatus` | Moves to the highest detent. |
| collapse | `(source?: ActionSource) => ChangeStatus` | Moves to the lowest detent. |

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| snapTo | number | Detent index; the entry lists each detent's name as an option. |
| expand | None | Moves to the highest detent. |
| collapse | None | Moves to the lowest detent. |

The entry's `value` is the current detent's name and its `range` the index range.

## Accessibility

- The sheet is a named group. Title is a heading.
- The handle is one adjustable element whose value is the current detent's name. VoiceOver swipes up and down, or TalkBack's scroll actions, move one detent. Double-tap moves up one detent and from the top back to the lowest. Custom actions jump to the highest (`expandLabel`) and lowest (`collapseLabel`) detents.
- VoiceOver's escape gesture, or the Escape key on Android, lowers the sheet to its lowest detent.
- With a Scrim at the highest detent, the content behind the sheet is hidden from assistive technologies, as it is out of reach for a finger. The scrim itself is never an element.
- Riding controls that have faded out take no touches and are hidden from assistive technologies.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | An embedded `UIView` panel with a pan recognizer that shares the touch with the inner `UIScrollView`, a closed-form spring on a display link, and `accessibilityPerformEscape`. The native panel stays inside its parent layout. | A `ViewGroup` panel with nested scrolling (`NestedScrollingParent3`) for the hand-off with the inner `RecyclerView`, the same spring on `Choreographer`, and detent semantics modeled on `BottomSheetBehavior`. |
| Verification | iOS harness and simulator. | Compile and emulator smoke run. TalkBack still needs device verification. |

## Related

- [Sheet](/docs/components/sheet/) opens a native modal route.
- [Dialog](/docs/components/dialog/) presents a short decision.
