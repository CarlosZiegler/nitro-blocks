# Demo page conventions

Every component demo in `apps/example/src/demos/` has the same shape, so a reader who opens any page knows how to read it. The Actions family (`button.tsx`, `icon-button.tsx`, `close-button.tsx`, `toggle-button.tsx`, `floating-action-button.tsx`, `pressable-feedback.tsx`) is the reference.

## The frame

```tsx
<DemoPage>
  <DemoSection title={t.example} description={...}>...</DemoSection>
  <DemoSection title={t.variants}>...</DemoSection>
  ...
</DemoPage>
```

- `DemoPage` is the scrolling container. It opens with the intro (below), adds the standard horizontal gutter, the space between sections (`spacing.xxxl`), and `insets.bottom + CONTROL_BAR_CLEARANCE` of bottom padding so the last section stays above the floating `Light / Glass` pills and the catalog tab bar. Do not render your own `ScrollView` unless the component owns its scroll (see the end of this page).
- `DemoSection` renders the section title (`headline`) and an optional one-line `description`. Every group of examples is a `DemoSection`.
- `DemoRow` lays examples side by side with wrap, for variants, sizes or icon placements.
- Demos used for promo recordings mark one `DemoSection` as `featured`. Launching a supported component URL with `?present=1` through `-exampleRoute` centers that section and removes the catalog chrome and section heading.

## The intro comes first, from the shell

`DemoPage` renders `DemoIntro` before the first section. The navigation bar already shows the component's name, so the intro is two lines:

1. **What it is**: the component's `summary` in `nitro-blocks/catalog`, the same sentence the docs site shows.
2. **When to use it**: one sentence that starts with "Use it", by slug in `demos/intros/<category>.ts`.

A new demo adds its "when to use it" line to the file for its catalog category. The `demo conventions` test in `apps/example/scripts/` fails when a demo has no intro.

## Sections, in this order

Use these headings, word for word, for these purposes, and keep this order. Include a section only when the component has something to show there; a missing section is better than an empty one.

| # | Heading | What goes in it |
|---|---|---|
| 1 | **Example** | One realistic use of the component, such as a checkout, a settings list or a booking. Real labels and values, never "Line 1", "Item A" or "Button 2". The `description` names the scenario. |
| 2 | **Variants** | The shapes or styles the component offers (primary/secondary, filled/outline, plain/inset, modes such as single and multiple). |
| 3 | **Sizes** | The sizes the component exposes. |
| 4 | **Composition** | What can go inside or around it: icons, accessories, counts, avatars, full width, headers and footers. |
| 5 | Feature sections | Behaviour that only this component has (a sheet's detents, a carousel's loop, a chart's curve). Each gets its own short heading named for the feature. |
| 6 | **States** | Disabled, loading or busy, error, empty, selected, read-only. |
| 7 | **Liquid Glass** | Glass variants and glass over media, always as `<DemoSection ... backdrop>`. With `-exampleSection glass` only these sections render, for screenshots. Other material comparisons (blur, opaque fallback) go here too. |
| 8 | **Accessibility & i18n** | Dynamic Type, spoken labels and actions, right-to-left, Reduce Motion, long labels in other locales. Only when the component does something non-obvious here. |
| 9 | **Controlled** | The app owns the value: `value` + `onChange`, with a readout of the current value. |
| 10 | **Controller** | The imperative API (`createApi`, `api.current?.press(...)`) and `agentId`: the app and the agent drive the component the same way touch does, with a readout of the last events. |

Rules for the table:

- Headings are exactly the words above (`States`, not `Disabled` or `Loading and errors`; `Liquid Glass`, not `Glass` or `Material`). Put the detail in the `description`.
- A demo whose whole point is one realistic flow (Wallet: `keypad`, `amount-field`, `passcode-lock`, `summary-list`, `activity-list`, `slide-to-confirm`) may have only **Example**, plus **States** or **Accessibility & i18n** when they apply.
- Feature sections come after Composition and before States, so the reader always meets the same sections in the same places.

## Headings, spacing, strings

- Never draw a section title by hand with `Text {...textStyle(tokens, "headline")}`; use `DemoSection`.
- Spacing inside a section comes from `DemoSection` (`spacing.md` between examples) and `DemoRow` (`spacing.sm`). Use `tokens.spacing.sm` or `tokens.spacing.md` when you need a column inside an example; do not invent per-page gaps or margins between sections.
- Every visible string goes through `defineStrings` + `useStrings`, in English. Keep strings short and concrete.
- Tour interactions (`tour/interactions.ts`) start a recording at a section by its heading. Rename the `section` there when you rename a heading.

## Imports

```tsx
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
```

If you need a layout the shell does not offer, add it to the shell with a short name and document it here.

## When the component owns the scroll

Lists, grids, tables, chat and full-screen sheets own their scroll container (`chat`, `data-table`, `grid`, `reorderable-grid`, `reorderable-list`, `persistent-sheet`, `foldables`). They do not use `DemoPage`, and instead:

- Render `<DemoIntro />` first in the scroll container's `header` (or above the content), with `insets.top + tokens.spacing.lg` above it so it clears the navigation bar.
- Use `DemoSection` for any titled block in the header or footer, with the same headings as above.
- Set the bottom content padding to `insets.bottom + CONTROL_BAR_CLEARANCE` so the last row clears the floating pills and the tab bar.
- Put demo controls (API buttons, reset, readouts) in a `footer` section titled **Controller**, so they scroll with the content.

`reorderable-list.tsx` is the reference for this variant.
