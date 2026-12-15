# Description

Description displays short instructions or context for a form field. Use it with Label.Scope when an editor should speak the same text as its hint.

## Usage

```tsx
import { Description } from "nitro-blocks/description";
import { Input } from "nitro-blocks/input";
import { Label } from "nitro-blocks/label";

export function DescriptionExample() {
  return (
    <Label.Scope label="Email address" description="Used for sign-in.">
      {(field) => <><Label.Root /><Input.Root {...field} /><Description.Root /></>}
    </Label.Scope>
  );
}
```

## States

A disabled description is dimmed. Empty helper text occupies no space.

## Props

### Description.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `string` | Scoped description | Visible helper text. |
| `disabled` | `boolean` | `false` | Dim the text. |
| `styles` | `PartStyles<DescriptionPart, DescriptionVariant, DescriptionSize, DescriptionState>` | — | Style resolvers keyed by part. |
| `agentId` | `string` | — | Identity in a reused view. |

## Styles

```tsx
import { Description } from "nitro-blocks/description";

<Description.Root children="Used for sign-in." styles={{ text: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }) }} />;
```

Resolvers receive `tokens`, `variant`, `size`, and `state`. State includes `disabled`.



`Description.Root` draws its `text` part with `useDescriptionPart(props, "text")`. The root takes only a string child, so there is no place for custom parts.

## Accessibility

A standalone description is static text. Within Label.Scope the native editor speaks this text as its hint and assistive technology skips the duplicate helper text.
