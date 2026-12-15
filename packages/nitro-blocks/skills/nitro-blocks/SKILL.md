---
name: nitro-blocks
description: Use when a NitroUI app has nitro-blocks installed or the user mentions NitroUI Kit, and the task is to build or change a screen, pick or compose component families (Button, TextField, Switch, Select, Sheet, ListGroup and the rest of the kit), wire controllers and values, theme with tokens, use Liquid Glass with its opaque fallback, make a screen operable by an agent (AgentProvider, AgentScope, snapshot, query, act, confirm), build a control the kit doesn't ship, copy a family's source through the shadcn registry, or test any of it.
---

# NitroUI Kit

NitroUI Kit gives a [NitroUI](https://nitro-ui.com) app 89 component families that render through native hosts. A family is a `Root` with named parts, a `styles` prop typed per part, a controller built by its primitive, and a registration in the kit's agent registry. A tap, a call on the controller and an agent step all land on the same action. `ThemeProvider` owns the semantic tokens for both schemes, respects iOS Reduce Transparency and decides which surfaces get Liquid Glass.

## Where the answers are

Use the copy installed in the project, because it matches the version the app builds against:

| Question | Look in |
| --- | --- |
| What does the package contain, and where? | `node_modules/nitro-blocks/llms.txt` |
| Which family fits, what are its parts, controller and agent actions? | [references/families.md](references/families.md), generated from the source |
| Props, defaults, variants, states, accessibility, platform notes of one family | `node_modules/nitro-blocks/src/components/<slug>/README.md`, only for the families you touch |
| Anything a README leaves open | The family's `index.ts` and `primitive.ts`. The package ships TypeScript sources, so those files are the API. |

The website mirrors these docs at https://nitroui.zietec.dev/docs/.

No kit in `node_modules` yet? Follow `INSTALL.md` from this package. The kit needs NitroUI 0.6.1, React 19.3.0 and direct dependencies on `nitro-ui-glass@0.6.1` and `nitro-links@0.6.1`. After installing, run `bun run nitro-ui prepare` and rebuild the native app.

## What are you doing?

| Task | Read |
| --- | --- |
| A screen made of existing families: settings, a form, a sheet, a list | [references/build-screen.md](references/build-screen.md) |
| A control with no family in the kit | [references/custom-control.md](references/custom-control.md) |
| Changing a family's own code inside the app | [references/copy-a-family.md](references/copy-a-family.md) |
| Any of the above, before you call it done | [references/agent-ready.md](references/agent-ready.md), then [references/testing.md](references/testing.md) |

## How the kit expects to be used

**Entries.** Every family has its own subpath (`nitro-blocks/switch`, `nitro-blocks/sheet`). Foundations live in `nitro-blocks/theme`, `agent`, `core`, `parts`, `semantics`, `material`, `icon` and `testing`. The package has no root entry. `nitro-blocks/runtime/*` belongs to registry copies; app code never imports it.

**Theme.** Mount a single `ThemeProvider` near the root and give it `scheme="light"` or `scheme="dark"` from the app's appearance state. The kit does not observe the system appearance for you. Screens read color, spacing, radius, type and motion from `useTokens()` (or the `tokens` a style resolver receives). A brand palette enters through `createTokens`; hex values in screen code are a mistake.

**Anatomy and styling.** Nest a family's parts inside its `Root`. Leave the `Root` empty to get the default anatomy. To restyle, give `styles` one resolver per part name; each gets `{ tokens, variant, size, state }` and returns `{ layout, style, text }`. Define the `styles` object outside the component or memoize it.

**Values.** Uncontrolled: `defaultValue`. Controlled: `value` plus `onValueChange(value, details)`, and the control shows nothing new until you render the next `value`. `details.source` says who asked (`"user"`, `"agent"` or `"api"`), and calling `details.preventDefault()` turns the change down.

**Names.** Interactive families require `label`. VoiceOver and TalkBack read it, and the agent registry reports it as `name`. It comes from the app's string catalog in the user's language. A glyph never names itself; the control around it does.

**Controllers.** Create one per mounted control, `const [api] = useState(switchPrimitive.createApi)`, and pass `api={api}`. Before mount and after unmount `api.current` is `undefined`.

**Motion.** Who owns an animation depends on who owns the interaction. [Motion and feel](https://nitroui.zietec.dev/docs/motion-and-feel/) explains what the platform does, what the kit does, how interrupted gestures and haptics behave, and what to check on a device.

**Glass.** Liquid Glass is for chrome that floats over content: toolbars, floating buttons, toasts, sheet grabbers, segmented pills. Body text never sits on glass. Look at the opaque fallback in light and dark.

**Irreversible actions.** The button that finally deletes, pays or sends gets a localized `confirm`. With it, an agent's press waits for a person to approve a native prompt.

**Lists.** Keys come from record ids, not from array positions.

**Reuse.** The roles `button`, `switch`, `checkbox`, `radio`, `tab` and `slider` already have families. Check [references/families.md](references/families.md) before writing `Semantics` with one of them yourself.

## Finishing a task

- [ ] `bun run nitro-ui prepare` and a native rebuild, if the kit was added or its version changed.
- [ ] The app's own `tsc --noEmit` passes.
- [ ] Tests written and run as [references/testing.md](references/testing.md) describes; each screen has its registry test from [references/agent-ready.md](references/agent-ready.md).
- [ ] The report lists every command with its exit code and everything left unchecked. The kit itself is verified on the iOS simulator only: Android is compile-checked, and TalkBack and device haptics have not been verified. Say so whenever the task depends on them.

## If the kit itself misbehaves

Suspect the kit when a family contradicts its README or a stack trace ends inside `nitro-blocks`. Don't let that block the task: work around it in app code and finish. Then isolate the problem in the smallest screen or test that uses only kit families, tell the user in one sentence what the kit does wrong, and ask whether they want it reported to https://github.com/CarlosZiegler/nitro-ui-sdk. Ask only once per problem. Draft the issue, show the user the full text, and submit it only after they say yes.
