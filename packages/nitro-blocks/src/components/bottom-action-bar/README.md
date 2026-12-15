# BottomActionBar

A docked summary and a primary action. The leading side shows a price, a subtitle and a link. The trailing side is the primary button. An optional notice sits above the bar, off the glass. The bar is flat until content scrolls under it, then it uses the kit's regular glass surface. It lifts above the keyboard and stays clear of the bottom safe area.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Anatomy

```tsx
import { BottomActionBar } from "nitro-blocks/bottom-action-bar";

<BottomActionBar.Root
  label="Plan"
  price="Yearly"
  subtitle="Billed today"
  linkLabel="Details"
  onLink={() => {}}
  actionLabel="Continue"
  rollingValue={96}
  notice="Taxes calculated at checkout."
  onAction={() => {}}
>
  <BottomActionBar.Notice />
  <BottomActionBar.Summary>
    <BottomActionBar.Price />
    <BottomActionBar.Subtitle />
    <BottomActionBar.Link />
  </BottomActionBar.Summary>
  <BottomActionBar.Action />
</BottomActionBar.Root>
```

| Part | Description |
| --- | --- |
| `BottomActionBar.Root` | The dock, the glass switch, keyboard inset and agent registration. |
| `BottomActionBar.Notice` | Alert strip above the bar. It is not on the glass. |
| `BottomActionBar.Summary` | Leading column. Defaults to price, subtitle and link. |
| `BottomActionBar.Price` | The summary title, usually a plan name or a total. |
| `BottomActionBar.Subtitle` | Secondary line. |
| `BottomActionBar.Link` | Text button. `href` wins over `onLink`. |
| `BottomActionBar.Action` | The primary button. Digits roll when `rollingValue` is set. |

Omitting `children` renders the notice (when `notice` is set) and the summary row with the button.

## Usage

Place the bar as a sibling of the scroll view, after it in the parent. A scroll view inside the bar is not observed, and the bar does not change the scroll view's content inset.

```tsx
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { BottomActionBar } from "nitro-blocks/bottom-action-bar";

export function PlanSummary() {
  return (
    <View layout={{ flex: 1 }}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ paddingBottom: 96 }}>{/* cards */}</ScrollViewContent>
      </ScrollView>
      <BottomActionBar.Root
        label="Plan"
        price="Yearly"
        subtitle="Billed today"
        actionLabel="Continue"
        rollingValue={96}
        onAction={() => {}}
      />
    </View>
  );
}
```

## Variants and sizes

There is one size. The button uses the kit button. Pass `formatRolling` to replace the default number format, which shows at most two fraction digits.

## States

`disabled` blocks the button, the controller and the agent. `busy` does the same and shows the button spinner in place of the rolling label. `occluded` forces the glass (`true`) or the flat bar (`false`). Leave it unset to follow the scroll view. Before the first report the bar stays flat. `avoidKeyboard` defaults to true. `safeArea` defaults to true. Set both false when a preview parent already handles those insets.

## Controlled

The bar does not own the price or the selection. Pass the current `rollingValue` and the bar rolls from the previous formatted string to the next. A length change remounts the row and snaps. Reduce Motion snaps every column.

```tsx
import { useState } from "react";
import { BottomActionBar } from "nitro-blocks/bottom-action-bar";

export function ControlledExample() {
  const [busy, setBusy] = useState(false);
  return (
    <BottomActionBar.Root
      label="Plan"
      price="$96"
      actionLabel="Pay"
      busy={busy}
      busyLabel="Paying"
      rollingValue={96}
      onAction={() => setBusy(true)}
    />
  );
}
```

## Props

### `BottomActionBar.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Spoken name of the bar and the agent name. The button keeps its own name. |
| `price` | `string` | `undefined` | Leading summary. Also the agent value when set. |
| `subtitle` | `string` | `undefined` | Secondary line. |
| `linkLabel` | `string` | `undefined` | Link title. Omitted when there is no `href` and no `onLink`. |
| `href` | `string` | `undefined` | URL for the link. Wins over `onLink`. |
| `onLink` | `(details: ActionDetails) => void` | `undefined` | Link action when `href` is omitted. |
| `actionLabel` | `string` | — | Button name when `rollingValue` is omitted. |
| `onAction` | `(details: ActionDetails) => void` | — | Primary action. |
| `busy` | `boolean` | `false` | Shows the spinner and blocks the action. |
| `busyLabel` | `string` | `undefined` | Spoken after the button name while busy. |
| `rollingValue` | `number` | `undefined` | When set, the button label is the formatted number and the digits roll. |
| `formatRolling` | `(value: number) => string` | `formatRollingValue` | Formats `rollingValue` for the button. |
| `notice` | `string` | `undefined` | Alert copy above the bar, outside the glass. |
| `occluded` | `boolean` | Measured | Forces glass or the flat bar. |
| `avoidKeyboard` | `boolean` | `true` | Lifts the bar by the keyboard inset. |
| `safeArea` | `boolean` | `true` | Pads for the bottom safe area while the keyboard is down. |
| `disabled` | `boolean` | `false` | Blocks the action. |
| `confirm` | `Confirmation` | `undefined` | Asked before the bar action and the button action. |
| `styles` | `BottomActionBarStyles` | `undefined` | Per-part style overrides. |
| `api` | `Controller<BottomActionBarActions>` | `undefined` | Controller from `bottomActionBarPrimitive.createApi()`. |
| `agentId` | `string` | `undefined` | Stable identity when the bar is recycled. |
| `layout` | `SharedViewProps["layout"]` | `undefined` | Layout merged onto the dock. |
| `children` | `ReactNode` | Notice and the summary row | Replaces the row inside the bar. |

### `BottomActionBar.Notice`, `BottomActionBar.Summary`, `BottomActionBar.Price`, `BottomActionBar.Subtitle`, `BottomActionBar.Link`, `BottomActionBar.Action`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `BottomActionBarPart` | The matching part | Style slot. |
| `children` | `ReactNode` | From the root props | Visible override. |

## Controller API

```tsx
import { BottomActionBar, bottomActionBarPrimitive } from "nitro-blocks/bottom-action-bar";

const api = bottomActionBarPrimitive.createApi();
<BottomActionBar.Root label="Plan" actionLabel="Pay" api={api} onAction={() => {}} />;
api.current?.press();
```

| Action | Signature | Result |
| --- | --- | --- |
| `press` | `(source?: ActionSource) => ActionStatus` | Runs the primary action. `"disabled"` while `disabled` or `busy`. |

The button plays its own press haptic. The bar does not add a second one.

## Styles

Resolvers receive `{ tokens, variant, size, state }`. `variant` is `"dock"`, `size` is `"md"`, and `state` is `{ disabled, busy, occluded }`.

Custom parts inside `BottomActionBar.Root` resolve styles with `useBottomActionBarPart(props, "price")`.

Set app-wide defaults with `createTheme({ components: { bottomActionBar: { parts: { /* … */ } } } })`.

## Accessibility

The bar is a group named by `label`. The notice is an alert. The button's spoken name is the formatted rolling value, or `actionLabel` when there is no rolling value. The rolling glyphs are hidden from assistive tech so the button name is spoken once. The link is a button with no extra haptic.

## Agent API

The agent name is `label`. The value is `price`, or the formatted rolling value when `price` is omitted. The nested button registers separately under its own name.

| Action | Arguments | Notes |
| --- | --- | --- |
| `press` | none | Runs `onAction`. Shares `confirm` with the button. |

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | The dock watches a sibling scroll view with KVO. It converts the content bottom once, so a scrolled offset is not applied twice, and reports only when the occluded boolean flips. Glass uses the kit capsule. The keyboard lift is a margin from `useKeyboardInset`. | The dock adds its own scroll observer and removes only that observer. It measures a framework ScrollView in the same coordinates as the bar and reports the same boolean. Glass falls back to the opaque material. |

Place the scroll view beside the bar, either directly or inside a sibling view. The rolling number is one native translation per digit column, not a per-frame JavaScript animation.

## Related

- [`Button`](../button/README.md)
- [`ChoiceCard`](../choice-card/README.md)
