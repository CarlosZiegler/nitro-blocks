# Nitro Blocks

An independent component kit for standalone NitroUI 0.6.1 apps. It pairs native controls, presentations and renderer views with typed React parts, attachable controllers and a local agent registry. The Components tab in `apps/example` has a demo for each of the 89 families.

## Use it in a NitroUI app

### Install the package

Install [`nitro-blocks` from npm](https://www.npmjs.com/package/nitro-blocks) in your app directory. Add Glass and Links as direct dependencies so NitroUI discovers both native modules.

```sh
bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

Rebuild the app when its native dependencies change. See [Installation](INSTALL.md) for other package managers and [source builds](INSTALL.md#from-source). The example app uses the workspace package.

Import components from their family subpaths.

```tsx
import { useState } from "react";
import { Button, buttonPrimitive } from "nitro-blocks/button";
import { ThemeProvider } from "nitro-blocks/theme";

export function SaveExample({ label, onSave }: { label: string; onSave(): void }) {
  const [saveButton] = useState(buttonPrimitive.createApi);

  return (
    <ThemeProvider scheme="light">
      <Button.Root api={saveButton} label={label} onPress={onSave}>
        <Button.Label>{label}</Button.Label>
      </Button.Root>
    </ThemeProvider>
  );
}
```

Create one controller per mounted instance. Its `current` is available while the component is attached. For example, `saveButton.current?.press()` invokes the same action as the button.

### Copy a family to edit it

Use the [source registry](INSTALL.md#copy-families-you-want-to-edit) to copy a family's TypeScript into your app. The copied sources use the installed package's theme, semantics host and native bindings.

## Agent skill

The package ships an agent skill, `skills/nitro-blocks`, and a docs index, `llms.txt`, for the version you install. The skill tells a coding agent how to pick and compose families, wire controllers and values, use tokens and Liquid Glass, make a screen agent-ready and test it. Its [family reference](skills/nitro-blocks/references/families.md) is generated from the catalog and the family sources by `pnpm --filter nitro-blocks skill:reference`, and the package tests fail when it is stale. `pnpm --filter nitro-blocks skill:snippets` type-checks the skill's examples.

Link the skill from the installed package so it updates with the kit. From the directory that holds `node_modules/nitro-blocks`:

```sh
mkdir -p .agents/skills .claude/skills
ln -s ../../node_modules/nitro-blocks/skills/nitro-blocks .agents/skills/nitro-blocks
ln -s ../../.agents/skills/nitro-blocks .claude/skills/nitro-blocks
```

`.agents/skills` is read by Codex and other agents that follow the shared skills layout, and `.claude/skills` by Claude Code. When the app lives in a workspace folder such as `apps/mobile`, create the links at the repository root and point them at `../../apps/mobile/node_modules/nitro-blocks/skills/nitro-blocks`. Commit the links, not a copy. Then add a line to the project's `AGENTS.md`: before using Nitro Blocks, follow the `nitro-blocks` skill and read `node_modules/nitro-blocks/llms.txt`.

## Component model

- **Primitive and controller.** Each primitive declares typed state, actions and part names. Value components use `value` or `defaultValue` and report changes through `onValueChange(value, details)`. The source is `user`, `agent` or `api`. Call `details.preventDefault()` to decline a change. A range can report previews during a drag and one `onValueCommit` at the end.
- **Parts and styles.** Named parts share the instance under `Root`. Parts that support reassignment accept a typed `part`. The `styles` map resolves each part from `{ tokens, variant, size, state }` to NitroUI `layout`, `style` and `text` props. OS-drawn parts expose the styling their native hosts support.
- **Theme.** Use `createTheme` to rebrand the kit from one place. Override semantic colors, fonts, density, motion and component parts over any preset, then pass the result to `ThemeProvider`. It follows system Reduce Motion and Reduce Transparency live. See the [customization guide](https://nitroblocks.dev/docs/theming/) and [token reference](TOKENS.md).
- **Agent registry.** Call `snapshot()`, `query({ within, role, name, text })` and `act({ steps })` on a registry from `nitro-blocks/agent`. Refs are scoped to the foreground route or presentation and expire when a control unmounts or its identity changes. Each step validates the ref, action and arguments before dispatch. A controlled action can return `requested` while the owner still holds the old value. Secure editor values are redacted and the only available agent action is focus. Mark the final delete, pay or send action for person-only native confirmation. Use `nitro-blocks/testing` to exercise the same action contract from a test.
- **Semantics host.** Custom views get native names, roles, state, headings and activation through `Semantics`. Editors, switches, sliders and pickers expose their own native accessibility. Use `announce()` when a status change needs an accessibility announcement.
- **Glass.** GlassSurface and Toolbar, Toast chrome and Sheet handles use Liquid Glass when supported and reduced transparency is off. Their fallback uses an elevated token surface and separator. Set the theme input to request opaque material.

## Families and verification

Browse the [component reference](https://nitroblocks.dev/docs/components/) for the full catalog, subpath imports, per-part styles and controller signatures. The example app exercises the families on iOS. Android support is compile-only. The repository also contains an isolated Kotlin editor harness. End-to-end Android interaction, TalkBack and physical-device haptics still need verification. See [platform support](https://nitroblocks.dev/docs/platform-support/).

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a family, native host and harness test.

## License

The package and its registry source copies are available under the [MIT License](LICENSE), copyright © 2026 Carlos Ziegler. The native package layout retains [Margelo’s separate MIT notice](LICENSE.nitro-ui-glass). LiveLine retains [Liveline’s MIT notice](src/components/live-line/LICENSE.liveline).
