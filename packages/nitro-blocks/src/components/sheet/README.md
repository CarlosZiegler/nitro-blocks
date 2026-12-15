# Sheet

Sheet opens a native modal route with one or more heights. Use it for a secondary task with its own controls. Short confirmations fit in Dialog.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Usage

```tsx
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  createStackNavigator,
  NavigationContainer,
  useNavigation,
  type StackNavigationProp,
} from "nitro-ui-navigation";
import { Sheet, sheetRouteOptions } from "nitro-blocks/sheet";

type Routes = { Home: undefined; Details: undefined };
type Navigation = StackNavigationProp<Routes>;
const Stack = createStackNavigator<Routes>();

function Home({ bridge }: { bridge: RefObject<Navigation | null> }) {
  const navigation = useNavigation<Navigation>();
  useLayoutEffect(() => {
    bridge.current = navigation;
    return () => { bridge.current = null; };
  }, [bridge, navigation]);
  return <Sheet.Trigger />;
}

export function DraftDetails() {
  const navigation = useRef<Navigation>(null);
  const [route] = useState(() => ({
    open() { navigation.current?.navigate("Details"); },
    close() {
      const current = navigation.current;
      if (current?.getState().routes.at(-1)?.name === "Details") current.pop();
    },
  }));

  return (
    <Sheet.Root label="Edit draft" title="Draft details" closeLabel="Close" route={route}>
      <NavigationContainer>
        <Stack.Navigator>
          <Stack.Screen name="Home">{() => <Home bridge={navigation} />}</Stack.Screen>
          <Stack.Screen name="Details" options={sheetRouteOptions({ variant: "half" })}>
            {() => <Sheet.Content><Sheet.Title /><Sheet.Close /></Sheet.Content>}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </Sheet.Root>
  );
}
```

## Anatomy

```tsx
import { Sheet } from "nitro-blocks/sheet";

<Sheet.Root label="Edit draft" title="Draft details" closeLabel="Close" route={{ open() {}, close() {} }}>
  <Sheet.Trigger />
  <Sheet.Content>
    <Sheet.Handle />
    <Sheet.Title />
    <Sheet.Footer><Sheet.Close /></Sheet.Footer>
  </Sheet.Content>
</Sheet.Root>;
```

| Part | Description |
| --- | --- |
| Root | Shares state across the presenting and presented routes. |
| Trigger | Named opening button on the presenting route. |
| Content | Hosts the presented body and scopes its agent controls. |
| Handle | Decorative grabber. |
| Title | Heading for the presented task. |
| Footer | Layout container for closing controls. |
| Close | Named button that closes the route. |

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| route | { open(): void, close(): void } | required | Callbacks that present and pop the modal route. |
| label | string | required | Trigger name. |
| title | string | required | Task heading. |
| closeLabel | string | required | Dismiss button name. |
| value / defaultValue | boolean | false | Controlled or initial visibility. |
| onValueChange | `(value: boolean, details: ActionDetails) => void` | — | Visibility request with source. |
| disabled | boolean | false | Blocks opening. |
| variant | `SheetPresentation["variant"]` | half | Variant sent to style resolvers. Configure the route options separately. |
| styles | SheetStyles | — | Part style resolvers. |
| api | `Controller<SheetActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | required | Navigator or routes containing the parts. |

### Trigger, Title, Close

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | SheetPart | component part | Style part to resolve. |
| children | string | matching Root text | Override visible label or title. |

### Content and Footer

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | SheetPart | component part | Style part to resolve. |
| children | ReactNode | required | Presented content or action controls. |

### Handle

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | SheetPart | handle | Style part to resolve. |

## Variants and sizes

`sheetRouteOptions` supports `half`, `full` and `stepped`. A stepped sheet accepts one to three strictly increasing fractions above zero and up to one. The initial detent is a zero-based index or `last`. Sizing follows the route's options.

## States

Set `disabled` to prevent opening. A presented task can still close. Swiping the sheet away requests a change from the user source.

## Controlled

Use `value` with `onValueChange` to own visibility, or `defaultValue` for initial uncontrolled visibility. The owner can decline using `details.preventDefault()`. A controlled value that remains true can present the route again after native dismissal.

```tsx
import { useState } from "react";
import { Sheet } from "nitro-blocks/sheet";

export function ControlledDraft({ route }: { route: { open(): void; close(): void } }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet.Root label="Edit draft" title="Draft details" closeLabel="Close" route={route} value={open} onValueChange={setOpen}>
      <Sheet.Trigger />
    </Sheet.Root>
  );
}
```

## Liquid Glass

The trigger and decorative Handle use `MaterialView`. They fall back to opaque token fills. The route body uses an opaque surface for legibility.

## Styles

```tsx
import { Sheet } from "nitro-blocks/sheet";

<Sheet.Root label="Edit draft" title="Draft details" closeLabel="Close" route={{ open() {}, close() {} }}
  styles={{ content: ({ tokens }) => ({ layout: { padding: tokens.spacing.xxl } }) }}>
  <Sheet.Trigger />
</Sheet.Root>;
```

Resolvers receive tokens, the variant, `system` size, and `open` and `disabled` state fields.

Custom parts inside `Sheet.Root` resolve their styles with `useSheetPart(props, "footer")`.

## Controller API

Create a binding with `sheetPrimitive.createApi()` and pass it to `Sheet.Root` as `api`. Read the mounted handlers from `api.current`.

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ChangeStatus` | Requests presentation. |
| close | `(source?: ActionSource) => ChangeStatus` | Requests dismissal. |

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Opens from the trigger. |
| close | None | Closes from the foreground presentation or its Close button. |

## Accessibility

Trigger and Close are named buttons. Title is a heading. The native route owns gestures, foreground focus and detent changes. Keep an accessible close control in the presented route.

## Platform notes

iOS honors native detents. Android uses the platform’s modal sizing. The dimming behind the sheet belongs to the platform sheet, so the Dialog overlay options do not apply here.

## Related

- [`Dialog`](../dialog/README.md)
- [`ActionSheet`](../action-sheet/README.md)
