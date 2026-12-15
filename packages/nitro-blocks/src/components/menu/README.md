# Menu

Menu organizes contextual commands into named sections and nested submenus. Use ActionSheet for a flat contextual decision with a prominent cancel action.

## Anatomy

```tsx
import { Menu } from "nitro-blocks/menu";

<Menu.Root label="More" name="Draft actions" cancelLabel="Cancel" groups={[]}>
  <Menu.Content>
    <Menu.Trigger />
  </Menu.Content>
</Menu.Root>;
```

| Part | Description |
| --- | --- |
| Root | Owns menu configuration and dispatch. |
| Trigger | Native tap trigger. |
| ContextTrigger | Native long-press trigger for the long-press variant. |
| Content / Group | Layout wrappers for custom trigger composition. |
| Label / Item | Optional text for custom composition. |
| Separator | Visual divider for custom composition. |

## Usage

```tsx
import { Menu } from "nitro-blocks/menu";

export function MenuExample() {
  return (
    <Menu.Root label="More" name="Draft actions" cancelLabel="Cancel" groups={[
      { label: "Organize", items: [
        { id: "sort", label: "Sort by", icon: "arrow.up.arrow.down", items: [
          { id: "date", label: "Last edited", selected: true, onPress: () => {} },
          { id: "name", label: "Name", onPress: () => {} },
        ] },
      ] },
    ]} />
  );
}
```

## Variants and sizes

`tap` opens immediately. `long-press` renders a context trigger and an accessible tap alternative by default. The native menu uses system sizing.

## States

Each item supports `disabled`, `destructive` and `selected`. A disabled submenu disables its descendants. Supply globally unique action IDs across sections and nesting.

## Controlled

The app owns selected checkmarks through each item's `selected` flag. Update the flag in `onPress` to reflect the new selection. Native presentation state follows the current menu session.

```tsx
import { useState } from "react";
import { Menu } from "nitro-blocks/menu";

export function SortMenu() {
  const [sortKey, setSortKey] = useState("date");

  return (
    <Menu.Root label="Sort" name="Sort drafts" cancelLabel="Cancel" groups={[
      { label: "Sort by", items: [
        { id: "date", label: "Last edited", selected: sortKey === "date", onPress: () => setSortKey("date") },
        { id: "name", label: "Name", selected: sortKey === "name", onPress: () => setSortKey("name") },
      ] },
    ]} />
  );
}
```

## Liquid Glass

The kit's material preference controls the trigger. Android uses its opaque system menu.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Tap trigger name. |
| name | string | required | Native menu title and agent name. |
| cancelLabel | string | required | Cancel label for the UIKit controller action list. |
| groups | `readonly MenuGroup[]` | required | Sections with optional labels and entries. |
| variant | MenuVariant | tap | Tap or long-press trigger. |
| contextLabel | string | required for long-press | Long-press trigger name. |
| disabled | boolean | false | Disables triggers and actions. |
| styles | `MenuStyles` | — | Part style resolvers. |
| api | `Controller<MenuActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | default anatomy | Custom trigger layout. |

### MenuItem and MenuSubmenu entries

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| id | string | required | Stable entry ID, globally unique for choices. |
| label | string | required | Visible and spoken entry name. |
| icon | string | — | iOS SF Symbol name. |
| disabled | boolean | false | Disabled entry. |
| items | `readonly MenuEntry[]` | submenu only | Nested choices or submenus. |
| selected / destructive | boolean | false | Choice checkmark or destructive emphasis. |
| onPress | (details) => void | required for choices | Dispatch callback. |
| confirm | Confirmation | — | Localized approval for an agent choice. |

### Trigger, ContextTrigger, Label, Item

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | MenuPart | component part | Style part to resolve. |
| children | string | Root label for triggers; required for Label and Item | Override or provide visible text. |

### Content, Group, Separator

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | MenuPart | component part | Style part to resolve. |
| children | ReactNode | required for Content and Group | Trigger composition. |

## Controller API

```tsx
import { useState } from "react";
import { Menu, menuPrimitive } from "nitro-blocks/menu";

export function DraftMenu() {
  const [api] = useState(menuPrimitive.createApi);
  return <Menu.Root api={api} label="More" name="Draft actions" cancelLabel="Cancel" groups={[]} />;
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ActionStatus` | Opens the native action list. |
| close | `(source?: ActionSource) => ActionStatus` | Dismisses the current menu. |
| press | `(id: string, source?: ActionSource) => ActionStatus` | Runs a leaf action from anywhere in the hierarchy while the menu is open and closes on acceptance. Returns `unavailable` when the menu is closed. |

## Styles

```tsx
import { Menu } from "nitro-blocks/menu";

<Menu.Root label="More" name="Draft actions" cancelLabel="Cancel" groups={[]}
  styles={{ trigger: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.full } }) }} />;
```

Resolvers receive tokens, the variant, `system` size and the `open` and `disabled` state fields. UIKit controls internal menu layout.

Custom parts inside `Menu.Root` resolve their styles with `useMenuPart(props, "label")`.

## Accessibility

Native buttons have named touch and accessibility actions. UIKit announces menu titles, section titles, option names, disabled state and selected checkmarks. A long-press menu can keep the tap alternative for discovery.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Opens from the trigger. |
| press | Leaf action ID string | The menu exposes enabled leaf options. Individual approvals are taken from `confirm`. |
| close | None | Dismisses the foreground menu. |

## Platform notes

iOS uses the system menu. On Android, the menu opens in a native popup.
