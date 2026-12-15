# Build a control the kit doesn't ship

First check [families.md](families.md): many "missing" controls are a family with custom parts, like a RadioGroup whose items you draw yourself. When nothing fits, build the control in the app from the same pieces the families use, so it has native accessibility, theme tokens and an agent entry:

| Piece | From | Gives the control |
| --- | --- | --- |
| `Semantics` | `nitro-blocks/semantics` | A native accessibility element: `label`, `role`, `value`, `hint`, `selected`, `checked`, `disabled`, `busy`, `heading`, `actions`, `onActivate`. It also takes every NitroUI view prop, so it can be the control's root view. |
| `useAgentControl(identity, control)` | `nitro-blocks/agent` | An entry in the agent registry, with typed actions. |
| `action(accepts, run, confirm?)`, `noArgs` | `nitro-blocks/agent` | An agent action whose arguments are checked at runtime by `accepts` before `run` gets them. |
| `activate(disabled, source, handler)` | `nitro-blocks/core` | Runs a handler with `details` and maps the result to `accepted`, `disabled`, `refused` or `unavailable`. |
| `useStableCallback(fn)` | `nitro-blocks/core` | A handler with a stable identity that always runs the latest props. |
| `useTokens()`, `textStyle()` | `nitro-blocks/theme` | Colors, spacing, radius, type. |

`Semantics` roles are `button`, `checkbox`, `switch`, `radio`, `tab`, `link`, `image`, `text`, `slider`, `group`, `menuitem`, `alert`, `progressbar` and `search` (`SemanticRole` in `src/native/semantics/index.ts`).

## Example: a delivery slot grid

```tsx
import { Text } from "nitro-ui-renderer";
import { action, useAgentControl } from "nitro-blocks/agent";
import { activate, useStableCallback, type ActionDetails, type ActionSource } from "nitro-blocks/core";
import { Semantics } from "nitro-blocks/semantics";
import { textStyle, useTokens } from "nitro-blocks/theme";

export type Slot = { id: string; label: string; available: boolean };

export function SlotGrid({
  label,
  slots,
  value,
  onValueChange,
  agentId,
}: {
  label: string;
  slots: readonly Slot[];
  value: string | undefined;
  onValueChange(id: string, details: ActionDetails): void;
  agentId?: string;
}) {
  const tokens = useTokens();
  const choose = useStableCallback((id: string, source: ActionSource) => {
    const slot = slots.find((item) => item.id === id);
    return activate(!slot?.available, source, (details) => onValueChange(id, details));
  });
  const isOpenSlot = (input: unknown): input is string =>
    typeof input === "string" && slots.some((slot) => slot.id === input && slot.available);

  useAgentControl(agentId, {
    component: "SlotGrid",
    role: "group",
    name: label,
    value: value ?? null,
    options: slots.filter((slot) => slot.available).map((slot) => ({ key: slot.id, name: slot.label })),
    actions: { select: action(isOpenSlot, (id, source) => choose(id, source)) },
  });

  return (
    <Semantics role="group" label={label} layout={{ flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.sm }}>
      {slots.map((slot) => {
        const selected = slot.id === value;
        return (
          <Semantics
            key={slot.id}
            role="button"
            label={slot.label}
            selected={selected}
            disabled={!slot.available}
            onActivate={() => choose(slot.id, "user")}
            layout={{
              minWidth: 44,
              minHeight: 44,
              paddingHorizontal: tokens.spacing.md,
              alignItems: "center",
              justifyContent: "center",
            }}
            style={{
              background: selected ? tokens.colors.accent : tokens.colors.default,
              cornerRadius: tokens.radius.control,
              opacity: slot.available ? 1 : tokens.opacity.disabled,
            }}
          >
            <Text {...textStyle(tokens, "callout", selected ? tokens.colors.accentForeground : tokens.colors.defaultForeground)}>
              {slot.label}
            </Text>
          </Semantics>
        );
      })}
    </Semantics>
  );
}
```

- Touch and the agent run the same `choose`, with `"user"` and `"agent"` as the source, so `onValueChange` sees who asked and can call `details.preventDefault()`.
- `useAgentControl` reads the latest control on every snapshot and step, so the guard and options follow the current props. Change `agentId` when a reused row shows a different record.
- Agent values must be `string`, `number`, `boolean` or `null` (`SafeValue` in `src/agent/registry.ts`). Set `secret: true` on a control whose value an agent must never read.
- If the control does something destructive, pass a localized `{ message, approveLabel, cancelLabel }` as the third argument to `action`.
- Give every touch target 44 points in `layout`, as above. Icons from `nitro-blocks/icon` are decorative; the `Semantics` element carries the name. `Icon` draws the SF Symbol on iOS and the kit's own glyph on Android for the common affordances (`androidGlyphNames`); pass `fallback` (an imported `.svg`) for any other symbol, or it renders nothing on Android.

## A controller and parts

When code outside the control needs to drive it, give it a controller: declare `const slotGridPrimitive = definePrimitive<SlotGridState, SlotGridActions>()({ parts: ["root", "slot"] })` with `nitro-blocks/core`, accept `api?: Controller<SlotGridActions>`, and attach your actions in a layout effect: `useLayoutEffect(() => api?.attach(actions), [api, actions])`. For named parts and a typed `styles` prop, use `createParts` and `usePartStyles` from `nitro-blocks/parts`. `CONTRIBUTING.md` in this package is the full contract the kit's own families follow.

Then make it agent-ready ([agent-ready.md](agent-ready.md)) and test it ([testing.md](testing.md)).
