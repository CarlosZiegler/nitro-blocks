# ActivityList

ActivityList shows transaction history in a native recycled viewport with sticky date headings.

## Usage

```tsx
import { ActivityList } from "nitro-blocks/activity-list";

export function Example() {
  return <ActivityList.Root label="Activity" emptyLabel="No activity" layout={{ height: 300 }}
    sections={[{ id: "today", label: "Today", items: [
      { id: "bakery", title: "Juniper Bakery", logo: "B",
        amount: { currency: "USD", minorUnits: -1860 } },
    ] }]} />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `ActivityList.Root` | Renders the default anatomy. |

## Props

### `ActivityList.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Localized accessible name. |
| `locale` | `string` | `en` | BCP 47 locale. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `sections` | `ActivitySection[]` | — | Ordered date sections with stable transaction IDs. |
| `emptyLabel, loadingLabel` | `string` | — | Localized empty and loading messages. |
| `loading` | `boolean` | `false` | Displays the loading placeholder. |
| `onSelect` | `function` | — | Receives a selected transaction and event details. |
| `onEndReached` | `function` | — | Requests another page once the current tail is visible. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `ActivityListStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { activityListPrimitive } from "nitro-blocks/activity-list";

const api = activityListPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `scrollTo` | `scrollTo(id)` | Action status. |
| `select` | `select(id, source?)` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `scrollTo` | `string` | Scrolls to a transaction ID. |
| `select` | `string` | Selects a transaction when the app provides a selection handler. |

## Accessibility

A row speaks the transaction name, status and both amounts when present.

## Platform notes

Give the list a bounded height or available flex space. Supply small HTTPS thumbnails for logos and a short fallback mark.

Keep section IDs unique and transaction IDs unique across sections. Append pages to `sections` and set `loading` while a request is in flight. The list preserves its viewport and sends changed row records to native. Remove `onEndReached` when the last page has loaded.
