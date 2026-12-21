# Build a screen from kit families

## 1. Pick the families

Begin with the job each control does. [families.md](families.md) summarizes every family; the table below resolves the pairs that are easy to mix up.

| On screen, someone wants to | Family |
| --- | --- |
| Trigger a command labelled with text | Button (`nitro-blocks/button`) |
| Run an action shown only as a glyph | IconButton (`nitro-blocks/icon-button`), still with a `label` |
| Dismiss a sheet, dialog or banner | CloseButton (`nitro-blocks/close-button`) |
| Open a URL or run an inline text action | LinkButton (`nitro-blocks/link-button`) |
| Keep an action pressed, or a group of pressed actions | ToggleButton (`nitro-blocks/toggle-button`) |
| The screen's one primary floating action | FloatingActionButton (`nitro-blocks/floating-action-button`) |
| Turn a persistent setting on or off | Switch (`nitro-blocks/switch`) |
| Choose independent options, or a mixed state | Checkbox (`nitro-blocks/checkbox`) |
| Choose exactly one of a few visible options | RadioGroup (`nitro-blocks/radio-group`) |
| Switch between a few views or modes | SegmentedControl (`nitro-blocks/segmented-control`) |
| Switch panels within one screen | Tabs (`nitro-blocks/tabs`) |
| Choose one option from a longer list | Select (`nitro-blocks/select`) |
| Enter one line of text with a label, hint and error | TextField (`nitro-blocks/text-field`) |
| Enter text in your own field layout | Input (`nitro-blocks/input`), or InputGroup (`nitro-blocks/input-group`) with adornments |
| Enter a password | SecureField (`nitro-blocks/secure-field`) |
| Enter a one-time code | InputOTP (`nitro-blocks/input-otp`) |
| Enter several lines | TextArea (`nitro-blocks/text-area`) |
| Search | SearchField (`nitro-blocks/search-field`) |
| Adjust a bounded value by dragging | Slider (`nitro-blocks/slider`) |
| Step a bounded number up or down | Stepper (`nitro-blocks/stepper`) |
| Pick a date | DatePicker (`nitro-blocks/date-picker`) |
| Pick a color | ColorPicker (`nitro-blocks/color-picker`) |
| Label a switch, checkbox or stepper row with a description | ControlField (`nitro-blocks/control-field`) |
| Grouped settings rows or records | ListGroup (`nitro-blocks/list-row`) |
| Confirm with a system alert, or a custom modal | Dialog (`nitro-blocks/dialog`) |
| Choose among actions for the current context | ActionSheet (`nitro-blocks/action-sheet`) |
| A secondary task with detents | Sheet (`nitro-blocks/sheet`) |
| Content anchored to its trigger | Popover (`nitro-blocks/popover`) |
| Actions from a button or a long press | Menu (`nitro-blocks/menu`) |
| A brief outcome with an optional action | Toast (`nitro-blocks/toast`) |
| An inline status message | Alert (`nitro-blocks/alert`) |
| Explain an empty screen and offer the next step | EmptyState (`nitro-blocks/empty-state`) |
| Show loading progress | Progress (`nitro-blocks/progress`), or Skeleton (`nitro-blocks/skeleton`) for placeholders |
| Floating commands on glass | Toolbar (`nitro-blocks/glass-surface`) |
| Text on the type scale | Text (`nitro-blocks/text`) |

If nothing fits, follow [custom-control.md](custom-control.md) for that one piece.

## 2. Read each family's README

Open `node_modules/nitro-blocks/src/components/<slug>/README.md` for each family you picked. Its Anatomy shows how the parts nest, Props lists every prop with its default, and Agent API lists what an agent can call. Use the exact prop names from there; don't guess them from another library.

## 3. Compose it

```tsx
import { View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Switch } from "nitro-blocks/switch";
import { TextField } from "nitro-blocks/text-field";
import { useTokens } from "nitro-blocks/theme";

export type ProfileLabels = {
  name: string;
  notifications: string;
  save: string;
  saving: string;
  deleteAccount: string;
  deletePrompt: string;
  deleteApprove: string;
  cancel: string;
};

export function ProfileForm({
  labels,
  name,
  onNameChange,
  notifications,
  onNotificationsChange,
  save,
  deleteAccount,
}: {
  labels: ProfileLabels;
  name: string;
  onNameChange(name: string): void;
  notifications: boolean;
  onNotificationsChange(on: boolean): void;
  save(): Promise<void>;
  deleteAccount(): void;
}) {
  const tokens = useTokens();
  return (
    <View layout={{ gap: tokens.spacing.lg, padding: tokens.spacing.gutter }}>
      <TextField.Root label={labels.name} value={name} onValueChange={onNameChange} contentType="name" />
      <Switch.Root label={labels.notifications} value={notifications} onValueChange={onNotificationsChange} />
      <Button.Root label={labels.save} busyLabel={labels.saving} onPress={save} />
      <Button.Root
        label={labels.deleteAccount}
        variant="danger"
        confirm={{ message: labels.deletePrompt, approveLabel: labels.deleteApprove, cancelLabel: labels.cancel }}
        onPress={deleteAccount}
      />
    </View>
  );
}
```

- An `onPress` that returns a promise keeps the Button busy until it settles, and a busy Button refuses further presses (`src/components/button/primitive.ts`).
- A `danger` or `danger-soft` Button without `confirm` still appears to agents but has no `press` action (`buttonAgentActions` in the same file).

To customize the button’s anatomy, pass children. `Button.Label` defaults to the root’s `label`.

```tsx
import { Button } from "nitro-blocks/button";

export function ShareButton({ label, share }: { label: string; share(): void }) {
  return (
    <Button.Root label={label} onPress={share}>
      <Button.Leading symbol="square.and.arrow.up" />
      <Button.Label />
    </Button.Root>
  );
}
```

## 4. Values and controllers

- `onValueChange(value, details)` runs before the change, for every source. In controlled mode, render the new `value` or the control stays where it was.
- Slider reports drag changes through `onValueChange`. A completed drag fires `onValueCommit` once if the accepted value differs from the starting value. Save in the commit. When the parent must be able to change the value later (a server sync, a reset), control it with `value` and `onValueChange` and still save in `onValueCommit`.
- A controller call on a controlled family can return `"requested"`: the owner hasn't rendered the new value yet. The statuses are `accepted`, `disabled`, `refused`, `unavailable` and `requested` (`ActionStatus` and `ChangeStatus` in `src/core/index.ts`).

```tsx
import { useState } from "react";
import { Slider, sliderPrimitive } from "nitro-blocks/slider";

export function Volume({ label, persist }: { label: string; persist(value: number): void }) {
  const [volume] = useState(sliderPrimitive.createApi);
  return <Slider.Root api={volume} label={label} defaultValue={40} min={0} max={100} onValueCommit={persist} />;
}
```

Inside `Volume`, a handler can call `volume.current?.increment()` to request one step with `source: "api"`.

## 5. Theme and tokens

`ThemeProvider` (`src/theme/index.ts`) requires `scheme`. Pass a design system as `theme` or omit it to use `defaultTokens`. The `glass` prop overrides the theme’s glass setting, which defaults to `true`. Both `reducedMotion` and `reducedTransparency` default to `false`. The provider follows the system's Reduce Motion (iOS) and removed animations (Android) and Reduce Transparency live; the two props only add the app's own request. Put one at the app root:

```tsx
import type { ReactNode } from "react";
import { ThemeProvider, createTheme } from "nitro-blocks/theme";

const brand = createTheme({
  light: { accent: "#1D4ED8", accentForeground: "#FFFFFF", focus: "#1D4ED8", link: "#1D4ED8" },
  dark: { accent: "#60A5FA", accentForeground: "#0B1220", focus: "#60A5FA", link: "#93C5FD" },
  radius: { control: 10, field: 10 },
});

export function AppTheme({ scheme, children }: { scheme: "light" | "dark"; children: ReactNode }) {
  return (
    <ThemeProvider scheme={scheme} theme={brand}>
      {children}
    </ThemeProvider>
  );
}
```

- `createTheme` merges overrides into a base theme (`src/theme/create-theme.ts`). The older `createTokens` alias and provider prop `tokens` still work. Pass only one of `theme` and `tokens`. Create it once, outside render. Override a fill with its `Foreground` pair, and usually `focus` and `link`.
- Pair fills with their `Foreground` colors. Only `accent`, `success`, `warning` and `danger` also have `Soft` and `SoftForeground` variants. Text uses `foreground` and `muted`. The legacy names (`text`, `textSecondary`, `primary`, `onPrimary`, `surfaceElevated`, `dangerText`, `dangerFill`, `onDanger`) still resolve; don't use them in new code.
- Type: `textStyle(tokens, "footnote", tokens.colors.muted)` gives props to spread on NitroUI `Text`. Variants are Apple's text styles, `largeTitle` to `caption2`.
- Motion: `motionDuration(theme, "fast")` returns zero when `reducedMotion` is on. Durations are seconds. A component prop may ask for more reduction (`reducedMotionFor(theme, local)`), never less. When the preference turns on mid-animation, stop the running animator and apply the final state.
- Native pickers and sheets follow `Appearance.setColorScheme(scheme)` from `nitro-ui-renderer`; call it when the app's scheme changes.

## 6. Liquid Glass and Reduce Transparency

`theme.material` is `"glass"` only when `glass` is requested, the OS supports Liquid Glass (iOS 26) and transparency is not reduced (`resolveMaterial` in `src/theme/index.ts`). `ThemeProvider` follows iOS Reduce Transparency live, and its `reducedTransparency` prop adds an app-level request for opaque surfaces. Android always draws the opaque fallback.

- Use the families that already draw glass: Button `glass` and `glass-prominent`, Toolbar, Toast, Sheet's handle and the others marked glass in [families.md](families.md).
- For your own floating chrome, wrap a labeled control in `MaterialView` from `nitro-blocks/material`, and merge nearby shapes with `MaterialGroup`. Neither carries semantics.
- Put glass over color (media, maps, a colorful backdrop) and check it with glass off: the fallback fill is `fallback?.background ?? tint ?? tokens.colors.overlay`.

## 7. Accessibility

- `label` is the spoken name; `hint` adds instructions. Keep the name stable while busy or disabled, and describe the state with state props (`busy`, `busyLabel`, `disabled`).
- Pressable hosts keep a 44-point minimum target. A custom `Semantics` control needs it in its `layout`.
- `announce(text)` from `nitro-blocks/semantics` speaks an outcome that doesn't move focus, like "Saved". FieldError and Toast announce on their own.
- Check by hand on a device: reading order of composed rows, focus after a sheet closes, the largest Dynamic Type sizes.

Next: [agent-ready.md](agent-ready.md), then [testing.md](testing.md).
