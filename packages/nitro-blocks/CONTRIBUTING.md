# Authoring a Nitro Blocks family

Every family follows the same contract. Read one finished family end to end before writing a new one.

## Files

| Path | Contents |
| --- | --- |
| `src/components/<slug>/primitive.ts` | `definePrimitive<State, Actions>()({ parts })`, the pure model (state transitions, `createValue`, press gates) and its controller actions. No React, no native imports. |
| `src/components/<slug>/<slug>.tsx` | The React parts. Thin: hooks own logic, components render. |
| `src/components/<slug>/use-<slug>.ts` | Optional hook when the root's logic exceeds ~40 lines. |
| `src/components/<slug>/index.ts` | Public exports: the compound object, the primitive, prop/part/variant/size types, `use<Name>Part`. |
| `src/components/<slug>/README.md` | The docs page (format below). The docs site renders it verbatim. |
| `src/native/<area>/*.nitro.ts`, `ios/<area>/*.swift`, `android/.../<area>/*.kt` | Only when the OS must own the interaction. |
| `test/<slug>.test.ts`, `test/types/<slug>.tsx` | Unit tests for the primitive/controller/resolver; type tests for invalid parts, variants and action arguments. |
| `apps/example/src/demos/<slug>.tsx` | The family's example screen. |
| `apps/example/__tests__/<slug>.harness.tsx` | The iOS harness test (`nitro-ui-harness`). |

The slug, display name, category, HeroUI/Expo mapping and glass flag live in `src/catalog.ts`.

## Component model (ui-sdk)

- **Primitive + controller.** `primitive.createApi()` returns a `Controller<Actions>`; the root attaches its actions in a layout effect (`useLayoutEffect(() => api?.attach(actions), [api, actions])`). Native events, the agent and the controller call the same actions and pass the original `source` (`"user" | "agent" | "api"`).
- **Values.** Controlled and uncontrolled through `createValue`: `value`/`defaultValue`, `onValueChange(value, details)`, `details.preventDefault()` declines, `onValueCommit` once per drag or range interaction. A controlled change returns `requested` until the owner re-renders; settle it with `useSettleChange`.
- **Parts.** `createParts<Part, Instance>(Name)`; custom children opt in with a typed `part` prop. The compound object is `Name.Root`, `Name.Label`, …; `Root` renders a sensible default anatomy when it has no children.
- **Styles.** A typed `styles` prop keyed by part; each resolver gets `{ tokens, variant, size, state }` and returns `{ layout, style, text }`. Resolve through `usePartStyles(...)` from `nitro-blocks/parts` so each part is computed once per context, never per render.
- **Agent.** `useAgentControl(agentId, { component, role, name, value, state, actions })` with `action(schema, run, confirm?)`. Secrets are redacted; the final destructive/pay/send action takes a localized `confirm`.

## Design system

Use semantic tokens only (`nitro-blocks/theme`): `colors.accent`/`accentForeground`/`accentSoft`/`accentSoftForeground` (and the same for `success`, `warning`, `danger`), `foreground`, `muted`, `surface*`, `overlay`, `default`/`defaultForeground`, `field*`, `border`, `separator`, `focus`, `link`, `backdrop`; `spacing.*`; `radius.*` (`control`, `field`, `card`, `sheet`, `full`); `text.<variant>` via `textStyle(tokens, variant, color?)`; `motion.*`; `shadow.*`; `control.sm|md|lg`; `opacity.disabled|pressed`. The legacy names (`text`, `textSecondary`, `primary`, `onPrimary`, `surfaceElevated`, `danger*`/`onDanger`) are being removed: migrate any you touch.

- **Variants name intent, not looks** (HeroUI): buttons use `primary | secondary | tertiary | outline | ghost | danger | danger-soft`, plus `glass | glass-prominent` where iOS 26 uses glass. Sizes are `sm | md | lg` with `md` the default; every touch target keeps at least 44 pt.
- **States.** Pressed (scale `motion.pressedScale` or dim to `motion.pressedOpacity`, animated natively with `view.animate`/`animateSpring`, never a per-frame JS loop), disabled (`opacity.disabled`, no actions), busy (spinner, stable label), focus (`focus` color ring on fields), invalid (`danger`).
- **Motion.** Durations from `tokens.motion`; zero them when `theme.reducedMotion` (`motionDuration(theme, "fast")`). `theme.reducedMotion` already includes the system preference, so native hosts take it as a prop instead of reading `UIAccessibility` or the animator scale themselves, and stop a running animation when it turns on.
- **Liquid Glass.** Use `MaterialView`/`MaterialGroup` from `nitro-blocks/material`. They draw glass only when `theme.material === "glass"` (requested, iOS 26+, transparency not reduced) and an opaque token surface otherwise. Glass belongs to the navigation layer (floating buttons, toolbars, toasts, sheet handles, segmented pills over content), never behind body text in the content layer.
- **Haptics.** `impact("light")` on button activation by touch only, `selectionChanged()` when a selection changes by touch, `notify(type)` with success/error feedback (`src/native/actions/haptics.ts`). Agent and API actions never vibrate.
- **Icons.** `Icon` from `nitro-blocks/icon` (SF Symbols on iOS, optional asset fallback). Icons are decorative; the control carries the name.

## Performance

No unneeded re-renders: stable callbacks (`useStableCallback`), memoized instances and context values, memoized style resolution (`usePartStyles`), `memo` on parts that receive stable props. No per-frame JS: animations run natively; scroll-driven effects are native views. Lists use NitroUI `List` with stable item keys.

## Accessibility

Custom controls wrap their touch target in `Semantics` (label, role, value, state, hint, `onActivate`). OS widgets set their own semantics natively. Labels are required props for anything interactive. Announce outcomes with `announce()`.

## README format (docs page)

```md
# <Name>

One or two paragraphs: what it is, when to use it, what to use instead.

## Anatomy
A tsx block with the compound parts, then a table: | Part | Description |

## Usage
The smallest working example.

## Variants and sizes
## States            (disabled, busy, invalid, read-only … whatever applies)
## Controlled        (when the family has a value)
## Liquid Glass      (when the family draws glass)

## Props
One table per part with props: | Prop | Type | Default | Description |

## Controller API
How to create and attach it, then | Action | Signature | Result |

## Styles
A `styles` example and the state fields the resolver receives.

## Accessibility
Roles, names, states and what VoiceOver/TalkBack announce.

## Agent API
| Action | Arguments | Notes | (or "Read-only" for display families)

## Platform notes
| | iOS | Android | — implementation and verification status. Android is written and compile-only on this machine.
```

Use English everywhere. Code samples must compile against the current API.

## Example demo

`apps/example/src/demos/<slug>.tsx` default-exports the demo component. Follow the [demo page conventions](https://github.com/CarlosZiegler/nitro-blocks/blob/main/apps/example/src/demos/CONVENTIONS.md) for the intro, section order and spacing, including demos with their own scroll container. Put visible strings in the demo's `defineStrings`/`useStrings` catalog.

## Native builds

Run Xcode and Gradle builds, harness runs and simulator installs one at a time on a machine, because they share DerivedData, simulators and Gradle daemons:

```sh
bun run nitro-ui test --platform ios --device <udid> <file patterns>
pnpm --filter example test:ios-ui --device <udid> [--record <file.mov>] [--only <Class/test>]
```

Harness tests can call native helpers directly. When a behavior depends on the platform's own gesture path, such as UIKit composing a date when one wheel turns, add an XCUITest to `apps/example/ios/NitroUIUITests` as well. The Xcode project uses a synchronized folder there, so new `.swift` files join the target without project edits.

On iOS, a loading `AutoSkeleton` traces on layout and caps scheduled traces at 15 tree walks per second. It reuses TextKit results while a label's text and layout inputs stay the same. Reduce Motion stops the display link. A four-per-second probe still picks up descendant changes that never request wrapper layout. Each probe walks the visible view tree, and explicit alpha masks are refreshed at the same cadence.

Nothing runs in CI, so run `pnpm release:check` and `pnpm check:all` from the repository root before opening a PR (see [Checks before a PR or merge](https://github.com/CarlosZiegler/nitro-blocks/blob/main/README.md#checks-before-a-pr-or-merge)). `check:all` includes the kit unit tests, the family README audit, the skill snippet check, and the documentation site checks. See the [root README](https://github.com/CarlosZiegler/nitro-blocks/blob/main/README.md#develop) for the required tools. Package typechecks and unit tests run freely.
