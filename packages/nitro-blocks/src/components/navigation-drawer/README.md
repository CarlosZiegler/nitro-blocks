# NavigationDrawer

The top-level destinations of an app in a side panel. On phones it is modal: it slides over the screen from its edge behind a scrim, follows the finger on an edge swipe and closes with a drag, a press on the scrim, Escape or Android back. From `wideBreakpoint` (840 points) on it stays open beside the content. Use `Tabs` for three to five peer views at the bottom of a screen, and `Sheet` for a task rather than navigation.

## Anatomy

```tsx
import type { ReactNode } from "react";
import { Text } from "nitro-ui-renderer";
import { NavigationDrawer } from "nitro-blocks/navigation-drawer";

const work = { key: "work", label: "Work", icon: "tag" };

export function Anatomy({ screen }: { screen: ReactNode }) {
  return (
    <NavigationDrawer.Root
      label="Mailboxes"
      items={[work]}
      panel={
        <>
          <NavigationDrawer.Header><Text>Amara Linden</Text></NavigationDrawer.Header>
          <NavigationDrawer.Section title="Labels">
            <NavigationDrawer.Item item={work} />
          </NavigationDrawer.Section>
        </>
      }
    >
      <NavigationDrawer.Content>
        <NavigationDrawer.Trigger label="Open mailboxes" />
        {screen}
      </NavigationDrawer.Content>
    </NavigationDrawer.Root>
  );
}
```

| Part | Description |
| --- | --- |
| `NavigationDrawer.Root` | The native host: the screen (its children), the panel, the scrim, the gestures, the spring, visibility, selection, controller and agent registration. |
| `NavigationDrawer.Content` | A container for the screen. The root already wraps its children in one; use it to style the `content` part. |
| `NavigationDrawer.Header` | A padded slot above or below the items, e.g. the account. |
| `NavigationDrawer.Section` | A group of items under an optional heading. |
| `NavigationDrawer.Item` | A destination: icon, label, badge and the selected state. |
| `NavigationDrawer.Trigger` | The menu button that opens and closes the drawer. It hides while the drawer is permanent. |

With `items` and no `panel`, the panel renders `header`, the items grouped by their `section`, and `footer`. Items inside a custom `panel` still need to be listed in `items`, which is what selection and the agent read.

## Usage

```tsx
import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { NavigationDrawer, type NavigationDrawerItem } from "nitro-blocks/navigation-drawer";

const mailboxes: NavigationDrawerItem[] = [
  { key: "inbox", label: "Inbox", icon: "tray", badge: 12, badgeLabel: "12 unread" },
  { key: "sent", label: "Sent", icon: "paperplane" },
  { key: "work", label: "Work", icon: "tag", section: "Labels" },
];

export function Mail() {
  const [mailbox, setMailbox] = useState("inbox");
  return (
    <NavigationDrawer.Root label="Mailboxes" items={mailboxes} value={mailbox} onValueChange={setMailbox}>
      <NavigationDrawer.Trigger label="Open mailboxes" />
      <Text>{mailbox}</Text>
    </NavigationDrawer.Root>
  );
}
```

## Variants and sizes

`mode` picks the presentation:

- `auto` (default): `modal` below `wideBreakpoint`, `permanent` from it on. Rotating an iPad or resizing a window switches between them.
- `modal`: over the screen with a scrim; focus is trapped in the panel while it is open.
- `dismissible`: beside the screen without a scrim. Opening resizes the screen's content in the same spring as the panel.
- `permanent`: always open beside the screen, with a hairline toward the content.

`width` defaults to 304 points and never exceeds the screen minus 56. `side` is `start` (the left edge, or the right in right-to-left layouts) or `end`; the native host resolves the edge from the layout direction and the panel's rounded corners face the content.

## States

- **Selected**: the item whose key is `value` draws the `accentSoft` indicator and is announced as selected.
- **Disabled**: `disabled` on an item dims it and refuses it; on the root it blocks opening, swipes and selection.
- **Badge**: `badge` shows a count or short status after the label; `badgeLabel` is what assistive technology says for it.
- **Swipes**: `swipeToOpen` (an edge swipe within `edgeWidth`, 24 points), `swipeToClose` (a drag on the panel or the scrim toward the edge) and `dismissOnOverlayPress` are on by default for a modal drawer. A released drag continues at the finger's speed: a quick flick commits even when it covered less than half the panel.

## Controlled

```tsx
import { useState, type ReactNode } from "react";
import { NavigationDrawer } from "nitro-blocks/navigation-drawer";

export function Controlled({ screen }: { screen: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <NavigationDrawer.Root label="Mailboxes" open={open} onOpenChange={(next, details) => {
      // A press on the scrim does not close this drawer; the trigger, swipes and back still do.
      if (details.reason !== "overlay") setOpen(next);
    }}>
      {screen}
    </NavigationDrawer.Root>
  );
}
```

`onOpenChange` receives `details.reason`: `trigger`, `swipe`, `overlay`, `escape` (Escape, the VoiceOver escape gesture or Android back) or `select`. A refused request (`preventDefault()`, or a controlled owner that keeps `open`) springs the panel back to where it was. `onValueChange` receives the chosen key; a modal drawer closes after a choice unless `closeOnSelect` is `false`.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | The spoken name of the navigation panel. |
| items | `readonly NavigationDrawerItem[]` | [] | Destinations with key, label, icon, badge, badgeLabel, section and disabled. |
| value / defaultValue | `string \| null` | null | Controlled or initial selected key. |
| onValueChange | `(key: string, details: ActionDetails) => void` | — | Selection request and source. |
| open / defaultOpen | boolean | false | Controlled or initial visibility. |
| onOpenChange | `(open: boolean, details: NavigationDrawerChangeDetails) => void` | — | Visibility request with its source and reason. |
| mode | NavigationDrawerMode | auto | `auto`, `modal`, `dismissible` or `permanent`. |
| wideBreakpoint | number | 840 | The width from which `auto` is permanent. |
| side | NavigationDrawerSide | start | The edge the panel opens from. |
| width | number | 304 | Panel width in points. |
| swipeToOpen | boolean | true | An edge swipe opens a modal drawer. |
| edgeWidth | number | 24 | Width of the edge area that starts the swipe. |
| swipeToClose | boolean | true | A drag toward the edge closes a modal drawer. |
| overlay | `"dim" \| "none"` | dim | The scrim behind a modal panel. |
| overlayOpacity | number | token alpha | Opacity of the `backdrop` color. |
| dismissOnOverlayPress | boolean | true | A press on the scrim closes the drawer. |
| closeOnSelect | boolean | true when modal | Close after an item is chosen. |
| disabled | boolean | false | Blocks opening, swipes and selection. |
| header / footer | ReactNode | — | Above and below the items. |
| panel | ReactNode | default panel | Replaces the panel content. |
| safeArea | boolean | true | Pads the panel by the screen's safe area; turn it off for a drawer inside a smaller region. |
| styles | NavigationDrawerStyles | — | Part style resolvers. |
| api | `Controller<NavigationDrawerActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | — | The screen. |

### Content, Header

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | NavigationDrawerPart | component part | Style part to resolve. |
| children | ReactNode | — | Content. |

### Section

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| title | string | — | The heading. |
| part | NavigationDrawerPart | section | Style part to resolve. |
| children | ReactNode | — | Items. |

### Item

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| item | NavigationDrawerItem | required | The destination. |
| part | NavigationDrawerPart | item | Style part to resolve. |
| children | ReactNode | icon, label and badge | Custom row content. |

### Trigger

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | The button's spoken name, e.g. "Open navigation". |
| part | NavigationDrawerPart | trigger | Style part to resolve. |

## Controller API

```tsx
import { useState } from "react";
import { NavigationDrawer, navigationDrawerPrimitive } from "nitro-blocks/navigation-drawer";
import { Button } from "nitro-blocks/button";

export function OpenFromCode() {
  const [api] = useState(navigationDrawerPrimitive.createApi);
  return (
    <NavigationDrawer.Root label="Mailboxes" api={api}>
      <Button.Root label="Show mailboxes" onPress={() => { api.current?.open(); }} />
    </NavigationDrawer.Root>
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ChangeStatus` | Opens a modal or dismissible drawer. |
| close | `(source?: ActionSource) => ChangeStatus` | Closes it. A permanent drawer answers `unavailable`. |
| toggle | `(source?: ActionSource) => ChangeStatus` | Opens or closes it. |
| select | `(key: string, source?: ActionSource) => ChangeStatus` | Chooses an enabled item, then closes a modal drawer. |

`resolveDrawerMode`, `groupDrawerItems` and `defaultWideBreakpoint` are the pure rules the root uses, exported for tests and custom panels.

## Styles

```tsx
import { NavigationDrawer } from "nitro-blocks/navigation-drawer";

<NavigationDrawer.Root
  label="Mailboxes"
  styles={{ panel: ({ tokens }) => ({ style: { background: tokens.colors.surfaceSecondary } }) }}
/>;
```

Resolvers receive tokens, the `standard` variant, the `md` size and the `open`, `mode`, `disabled` and `value` state fields. Parts: `root`, `content`, `panel`, `header`, `section`, `sectionTitle`, `item`, `itemIcon`, `itemLabel`, `itemBadge`, `trigger`. Custom parts inside `NavigationDrawer.Root` resolve their styles with `useNavigationDrawerPart(props, "item")`.

## Motion

The panel and the scrim share one progress value. The panel slides from its edge; the scrim is a separate layer over the screen that never moves and only fades, in parallel. Opening uses `motion.spring.snappy`; closing uses a shorter, critically damped spring so the panel never lingers. A drag takes over the running spring where it is, and a release hands the finger's velocity to the spring. A dismissible drawer animates the screen's layout natively in the same spring, so the content resizes without a JavaScript frame loop. With Reduce Motion, a programmatic open or close crossfades the panel in place; a drag still follows the finger. `drawerMotion(tokens, reduced)` returns the values the host uses.

## Accessibility

The panel is a group named by `label`. While a modal drawer is open the screen behind it is hidden from VoiceOver (`accessibilityViewIsModal`) and TalkBack (`importantForAccessibility`), keyboard focus stays in the panel, VoiceOver moves to the panel, and focus returns to where it was after it closes. Escape, the VoiceOver escape gesture and Android back close it. Items are buttons announced with their label, badge and selected state; section headings are headings. The trigger is a 44 pt icon button with a required name.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Opens the drawer. A controlled owner can decline. |
| close | None | Closes it. |
| select | Item key string | Chooses an enabled item; its options list the enabled items. |

The agent sees the drawer with role `navigation`, the selected key as its value and `selected` while it is open. Agent and controller calls never vibrate.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | A UIKit host with content, scrim and panel layers, a pan gesture limited to the edge that waits for the navigation back swipe, a display-link spring, and `NitroLayout` re-solving the screen for the dismissible mode. | A `FrameLayout` host that intercepts edge and close drags with a velocity tracker, a Choreographer spring, an `OnBackPressedCallback`, gesture exclusion over the open panel, and a bounds transition for the dismissible mode. |
| Edge swipe | On the leading edge of a pushed screen the system back swipe wins; on a root screen the drawer opens. Use `side="end"` or `swipeToOpen={false}` when the leading edge must stay free. | With gesture navigation, Android takes swipes from the screen edges for back; the edge swipe opens the drawer with three-button navigation, and the trigger always does. |
| Verification | iOS harness and simulator screenshots. | Builds and runs on the Pixel 7a emulator. |
