# ChoiceCard

Large selectable cards for one choice or several. Each card can show a title, description, price, a struck-through compare-at price, a badge and an icon. The selected card can reveal extra detail. Use it for a plan picker or a grid of add-ons. Use `RadioGroup` for a short list of plain rows.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Anatomy

```tsx
import { ChoiceCard } from "nitro-blocks/choice-card";

<ChoiceCard.Root label="Plan" defaultValue={["yearly"]}>
  <ChoiceCard.Label />
  <ChoiceCard.Item
    value="yearly"
    title="Yearly"
    description="Best for a full year"
    price="$96"
    compareAt="$144"
    badge="Save 20%"
    detail="Billed once a year."
  >
    <ChoiceCard.Indicator />
    <ChoiceCard.Title />
    <ChoiceCard.Description />
    <ChoiceCard.Price />
    <ChoiceCard.Badge />
    <ChoiceCard.Content />
  </ChoiceCard.Item>
  <ChoiceCard.Hint>Taxes calculated at checkout.</ChoiceCard.Hint>
</ChoiceCard.Root>
```

| Part | Description |
| --- | --- |
| `ChoiceCard.Root` | Selection state, the group label, controller attachment and agent registration. |
| `ChoiceCard.Label` | Visible group name. Hidden from a second screen-reader stop. |
| `ChoiceCard.Hint` | Helper text under the group. Hidden from a second stop. |
| `ChoiceCard.Item` | One card. Its children replace the default anatomy. |
| `ChoiceCard.Indicator` | The check. It stays mounted so a later selection can spring in. |
| `ChoiceCard.Title` | Card title. |
| `ChoiceCard.Description` | Secondary line. |
| `ChoiceCard.Price` | Price, with the compare-at price struck through beside it. |
| `ChoiceCard.Badge` | Short status such as "Popular" or "Save 20%". |
| `ChoiceCard.Icon` | SF Symbol for the card. Android uses the kit glyph. |
| `ChoiceCard.Content` | The detail revealed while the card is selected. |

Passing `items` renders that anatomy for you, including each item's `detail`. Part children replace that anatomy. `ChoiceCard.Content` shows `detail` when it has no children. Loose children stay the expanded detail. When both `items` and `Item` children are set, `items` wins.

## Usage

```tsx
import { ChoiceCard } from "nitro-blocks/choice-card";

export function SelectPlan() {
  return (
    <ChoiceCard.Root label="Plan" defaultValue={["yearly"]} items={[
      { value: "monthly", title: "Monthly", price: "$12", compareAt: "$15" },
      { value: "yearly", title: "Yearly", price: "$96", compareAt: "$144", badge: "Save 20%", detail: "Billed once a year." },
    ]} />
  );
}
```

## Variants and sizes

`variant` is `list` (default) or `grid`. A grid wraps icon tiles at about half the row width. `selection` is `single` (a radio group, default) or `multiple` (a checkbox group). `size` is `sm`, `md` (default) or `lg`. `sm` and `md` keep a 44 pt minimum. `lg` uses the large control height. Grid tiles are taller.

```tsx
import { ChoiceCard } from "nitro-blocks/choice-card";

<ChoiceCard.Root label="Add-ons" selection="multiple" variant="grid" items={[
  { value: "priority", title: "Priority", icon: "star.fill" },
  { value: "alerts", title: "Alerts", icon: "bell.fill" },
]} />
```

## States

`disabled` on the root blocks every card. `disabled` on an item, or its key in `disabledKeys`, blocks that card. A disabled card does not change from touch, the controller or the agent. The selected border and the check rest immediately when Reduce Motion is on.

```tsx
import { ChoiceCard } from "nitro-blocks/choice-card";

<ChoiceCard.Root label="Plan" defaultValue={["monthly"]} items={[
  { value: "monthly", title: "Monthly", price: "$12" },
  { value: "enterprise", title: "Enterprise", disabled: true },
]} />
```

## Controlled

`value` is the selected keys, for one choice and for several. Omit it and pass `defaultValue` to let the card keep the selection. An empty array is allowed. Unknown keys are dropped. A single choice keeps the first key.

Choosing the selected radio again does nothing and does not clear it. In a multiple group, `select` adds a key and `toggle` adds or removes it.

```tsx
import { useState } from "react";
import { ChoiceCard } from "nitro-blocks/choice-card";

export function ControlledExample() {
  const [plan, setPlan] = useState<readonly string[]>(["yearly"]);
  return (
    <ChoiceCard.Root
      label="Plan"
      value={plan}
      onValueChange={(next) => setPlan(next)}
      items={[{ value: "yearly", title: "Yearly", price: "$96" }]}
    />
  );
}
```

Call `preventDefault()` on the details to refuse the change. A controlled owner that does not adopt the next keys refuses the agent after the render.

## Props

### `ChoiceCard.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Required spoken group name and agent name. |
| `hint` | `string` | `undefined` | Helper text under the group. |
| `items` | `readonly ChoiceCardItem[]` | `undefined` | Cards to render. Wins over `Item` children. |
| `value` | `readonly string[]` | `undefined` | Controlled selected keys. |
| `defaultValue` | `readonly string[]` | `[]` | Initial keys when `value` is omitted. |
| `onValueChange` | `(keys: readonly string[], details: ActionDetails) => void` | `undefined` | Called when the selection would change. |
| `variant` | `"list" \| "grid"` | `"list"` | A column of cards or a wrapping grid. |
| `selection` | `"single" \| "multiple"` | `"single"` | Radio or checkbox behavior. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Padding and title size. The tap target stays at least 44 pt. |
| `disabled` | `boolean` | `false` | Disables every card. |
| `disabledKeys` | `readonly string[]` | `[]` | Keys that cannot be selected. |
| `locale` | `"en" \| "de" \| "pt-BR" \| "fr"` | `"en"` | Copy for the position phrase and the struck-through price. |
| `labels` | `ChoiceCardLabels` | From `locale` | Replaces the built-in copy. |
| `styles` | `ChoiceCardStyles` | `undefined` | Per-part style overrides. |
| `api` | `Controller<ChoiceCardActions>` | `undefined` | Controller from `choiceCardPrimitive.createApi()`. |
| `agentId` | `string` | `undefined` | Stable identity when the group is recycled. |
| `layout` | `SharedViewProps["layout"]` | `undefined` | Layout merged onto the group. |
| `children` | `ReactNode` | The default anatomy when `items` is set | `Item`, `Label`, `Hint` or other content. |

### `ChoiceCard.Item`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ChoiceCardPart` | `"item"` | Style slot for this card. |
| `value` | `string` | — | Stable key. |
| `label` | `string` | Built from the visible fields | Spoken name. Replaces the generated phrase. |
| `title` | `string` | — | Visible title. |
| `description` | `string` | `undefined` | Secondary line. |
| `price` | `string` | `undefined` | Current price. |
| `compareAt` | `string` | `undefined` | Struck-through price. Spoken as a was/now phrase. |
| `badge` | `string` | `undefined` | Short status pill. |
| `icon` | `string` | `undefined` | SF Symbol. |
| `disabled` | `boolean` | `false` | This card cannot be selected. |
| `detail` | `string` | `undefined` | Copy revealed while selected. `Content` shows it when that part has no children. |
| `children` | `ReactNode` | `detail` | Part children replace the default anatomy. Other children replace `detail`. |

### `ChoiceCard.Label`, `ChoiceCard.Hint`, `ChoiceCard.Indicator`, `ChoiceCard.Title`, `ChoiceCard.Description`, `ChoiceCard.Price`, `ChoiceCard.Badge`, `ChoiceCard.Icon`, `ChoiceCard.Content`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ChoiceCardPart` | The matching part | Style slot. |
| `children` | `ReactNode` | From the item or the root | Visible override. `Label` and `Hint` take a string. |

## Controller API

```tsx
import { ChoiceCard, choiceCardPrimitive } from "nitro-blocks/choice-card";

const api = choiceCardPrimitive.createApi();
<ChoiceCard.Root label="Plan" api={api} items={[{ value: "yearly", title: "Yearly" }]} />;
api.current?.select("yearly");
```

| Action | Signature | Result |
| --- | --- | --- |
| `select` | `(key: string, source?: ActionSource) => ChangeStatus` | Selects `key`. In a multiple group it adds the key. `"disabled"` or `"unavailable"` when the card cannot be chosen. |
| `toggle` | `(key: string, source?: ActionSource) => ChangeStatus` | Selects a radio, or adds and removes a checkbox. Choosing the selected radio again is accepted and changes nothing. |

## Styles

Resolvers receive `{ tokens, variant, size, state }`. `state` is `{ disabled, selection, value }`.

```tsx
import { ChoiceCard } from "nitro-blocks/choice-card";

<ChoiceCard.Root
  label="Plan"
  styles={{
    item: ({ tokens, state }) => ({
      style: { background: state.value.length > 0 ? tokens.colors.surface : tokens.colors.background },
    }),
  }}
  items={[{ value: "yearly", title: "Yearly" }]}
/>
```

Custom parts inside `ChoiceCard.Root` resolve styles with `useChoiceCardPart(props, "title")`.

Set app-wide defaults with `createTheme({ components: { choiceCard: { parts: { /* … */ } } } })`.

## Accessibility

The group is a semantic group named by `label`. Each card is a radio or a checkbox. Its spoken name joins the title, the was/now price, the badge and the description. Pass `label` on the item to replace that phrase. The value is the position, such as "1 of 3, selected". `locale` selects English, German, Brazilian Portuguese or French. A touch that changes the selection plays `selectionChanged()`. Agent and API changes stay quiet.

## Agent API

The agent role is `radiogroup` for a single choice and `group` for several. The value is the selected keys joined by a comma. Options omit disabled cards.

| Action | Arguments | Notes |
| --- | --- | --- |
| `select` | `string` (item key) | Selects an enabled key and settles a controlled update. |
| `toggle` | `string` (item key) | Toggles an enabled key and settles a controlled update. |

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | Renderer views, a semantic group and native springs. The check uses the snappy spring. The border fades with the state-change duration. Expanded detail uses the disclosure duration. | The same renderer views. Icons use the kit glyph. |

## Related

- [`RadioGroup`](../radio-group/README.md)
- [`BottomActionBar`](../bottom-action-bar/README.md)
