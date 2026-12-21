---
name: nitro-blocks
description: Use when a NitroUI app has nitro-blocks installed or the user mentions Nitro Blocks, and the task is to build or change a screen, pick or compose component families (Button, TextField, Switch, Select, Sheet, ListGroup and the rest of the kit), wire controllers and values, theme with tokens, use Liquid Glass with its opaque fallback, make a screen operable by an agent (AgentProvider, AgentScope, snapshot, query, act, confirm), build a control the kit doesn't ship, copy a family's source through the shadcn registry, or test any of it.
---

# Nitro Blocks

Nitro Blocks gives a [NitroUI](https://nitro-ui.com) app 89 component families that render through native hosts. Start with the family's `Root` and named parts. Check its README for supported styles, controller methods and agent actions. Where a control supports all three, touch, controller calls and agent steps share the same action. `ThemeProvider` owns the semantic tokens for both schemes, respects iOS Reduce Transparency and decides which surfaces get Liquid Glass.

## Where the answers are

Use the copy installed in the project, because it matches the version the app builds against:

| Question | Look in |
| --- | --- |
| What does the package contain, and where? | `node_modules/nitro-blocks/llms.txt` |
| Which family fits, what are its parts, controller and agent actions? | [references/families.md](references/families.md), generated from the source |
| Props, defaults, variants, states, accessibility, platform notes of one family | `node_modules/nitro-blocks/src/components/<slug>/README.md`, only for the families you touch |
| Anything a README leaves open | The family's `index.ts` and `primitive.ts`. The package ships TypeScript sources, so those files are the API. |

The website mirrors these docs at https://nitroblocks.dev/docs/.

If the app uses NitroUI 0.6.1 and React 19.3.0 and the kit is missing, [install it from npm](../../INSTALL.md#install-the-package) with `bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1`. Run `bun run nitro-ui prepare` and rebuild the native app.

The optional `nitro-blocks/foldable` entry needs the separate `nitro-blocks-foldable` native module. It is **in progress** and unreleased. From the checkout root, run `pnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks-foldable...` before running `npm pack` in `packages/nitro-blocks-foldable`. The `prepack` script runs Nitrogen to generate the native bindings. Install the archive in the app because a direct directory install skips this step. See the [Foldables guide](https://nitroblocks.dev/docs/foldables/#install) for the install commands and layout examples.

## Run on an iOS simulator

Use an Apple Silicon Mac with Bun, Xcode 27 and an iOS Simulator runtime. Boot the target and find its UDID with `xcrun simctl list devices booted`. Run `bun run start` in the app directory. In a second terminal there, run `bun run ios --device <UDID>` with that ID. The `i` shortcut prefers the first booted simulator whose name starts with `iPhone`, so it can skip a renamed device.

The dev server defaults to port 8081. To change it, export `NITRO_DEV_SERVER_URL=http://localhost:<port>` in both terminals before running `bun run start` and `bun run ios`. Replace `<port>` with the same free port in each terminal, for example `8099`.

The installation screen can show a “Text renderer” hint from `Switch.Label` in Debug. This is expected. Tap the switch to verify that it toggles.

## What are you doing?

| Task | Read |
| --- | --- |
| A screen made of existing families: settings, a form, a sheet, a list | [references/build-screen.md](references/build-screen.md) |
| A control with no family in the kit | [references/custom-control.md](references/custom-control.md) |
| Changing a family's own code inside the app | [references/copy-a-family.md](references/copy-a-family.md) |
| Any of the above, before you call it done | [references/agent-ready.md](references/agent-ready.md), then [references/testing.md](references/testing.md) |

## How the kit expects to be used

**Entries.** Every family has its own subpath (`nitro-blocks/switch`, `nitro-blocks/sheet`). Foundations live in `nitro-blocks/theme`, `agent`, `core`, `parts`, `semantics`, `material`, `icon` and `testing`. The package has no root entry. `nitro-blocks/runtime/*` belongs to registry copies; app code never imports it.

**Theme.** Mount a single `ThemeProvider` near the root and give it `scheme="light"` or `scheme="dark"` from the app's appearance state. The kit does not observe the system appearance for you. Screens read color, spacing, radius, type and motion from `useTokens()` (or the `tokens` a style resolver receives). Build a brand palette with `createTheme` and pass it to the provider as `theme`.

**Anatomy and styling.** Nest a family's parts inside its `Root`. Use the default anatomy where available. Check which children the family requires. To restyle, give `styles` one resolver per part name; each gets `{ tokens, variant, size, state }` and returns `{ layout, style, text }`. Define the `styles` object outside the component or memoize it.

**Layout.** Multiword layout values use kebab case. For example, use `layout={{ justifyContent: "space-around" }}` on a NitroUI `View`.

**Live data.** On `LiveLine.Root` from `nitro-blocks/live-line`, `paused` stops scrolling. The value badge still follows incoming samples. Stop pushing data to the stream or buffer to freeze the reading too.

**Values.** For controls such as Switch, use `defaultValue` for uncontrolled state or `value` with `onValueChange(value, details)` for controlled state. A controlled change appears when you render the next `value`. `details.source` says who asked (`"user"`, `"agent"` or `"api"`), and calling `details.preventDefault()` turns the change down.

**Names.** Give each control a localized spoken name from the app's catalog. Most controls use `label` for both accessibility and the agent entry's `name`. Some use a title or an item label. A glyph never names itself; the control around it does.

**Controllers.** For a Switch, import `switchPrimitive` from `nitro-blocks/switch`, create one controller per mount with `const [api] = useState(switchPrimitive.createApi)` and pass `api={api}` to `Switch.Root`. Before mount and after unmount `api.current` is `undefined`.

**Motion.** Who owns an animation depends on who owns the interaction. [Motion and feel](https://nitroblocks.dev/docs/motion-and-feel/) explains what the platform does, what the kit does, how interrupted gestures and haptics behave, and what to check on a device.

**Glass.** Liquid Glass is for chrome that floats over content: toolbars, floating buttons, toasts, sheet grabbers, segmented pills. Body text never sits on glass. Look at the opaque fallback in light and dark.

**Irreversible actions.** The button that finally deletes, pays or sends gets a localized `confirm`. With it, an agent's press waits for a person to approve a native prompt.

**Lists.** Keys come from record ids, not from array positions.

**Reuse.** The roles `button`, `switch`, `checkbox`, `radio`, `tab` and `slider` already have families. Check [references/families.md](references/families.md) before writing `Semantics` with one of them yourself.

## Finishing a task

- [ ] `bun run nitro-ui prepare` and a native rebuild, if the kit was added or its version changed.
- [ ] The app's own `tsc --noEmit` passes.
- [ ] Tests written and run as [references/testing.md](references/testing.md) describes; each screen has its registry test from [references/agent-ready.md](references/agent-ready.md).
- [ ] The report lists every command with its exit code and everything left unchecked. The kit itself is verified on the iOS simulator only: Android is compile-checked, and TalkBack and device haptics have not been verified. Say so whenever the task depends on them.

## Contributing to the package

In a repository checkout, run `pnpm release:check` and `pnpm check:all` locally before opening a PR. Only the owner publishes from their machine with npm 2FA. There is no release CI, trusted publisher or provenance for new versions. Leave tagging and publication to the owner.

## If the kit itself misbehaves

Suspect the kit when a family contradicts its README or a stack trace ends inside `nitro-blocks`. Don't let that block the task: work around it in app code and finish. Then isolate the problem in the smallest screen or test that uses only kit families, tell the user in one sentence what the kit does wrong, and ask whether they want it reported to https://github.com/CarlosZiegler/nitro-blocks. Ask only once per problem. Draft the issue, show the user the full text, and submit it only after they say yes.
