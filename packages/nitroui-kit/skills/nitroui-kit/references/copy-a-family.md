# Copy a family's source into the app

The kit ships a [shadcn](https://ui.shadcn.com) registry. Copying a family writes its controller, parts, styles and component code to the app's `src/ui/<slug>/`, so you can edit them. The copies still import the shared agent registry, tokens, theme, semantics and native view registrations from the installed package, so the package stays installed and `ThemeProvider` still comes from `nitroui-kit/theme`.

Copy a family only when the task needs to change its code. To change only how it looks, use its `styles` prop; to change its theme, use `createTokens`.

## Steps

1. The package must be installed first (`INSTALL.md`). Before `nitroui-kit` is published to npm, shadcn asks the package manager for the kit version range (`nitroui-kit@^0.1.0`). Use the local archive and Bun `resolutions` entry in [Install the package](../../../INSTALL.md#install-the-package).
2. From the app directory, add any component directly from its public URL (no `registries` config required) and prepare native code:

   ```sh
   npx shadcn@4.24.1 add https://nitroui.zietec.dev/r/button.json
   bun run nitro-ui prepare
   ```

   Optionally, map `@nitroui` in `components.json` or `package.json` for short names:

   ```json
   {
     "registries": {
       "@nitroui": "https://nitroui.zietec.dev/r/{name}.json"
     }
   }
   ```

   ```sh
   npx shadcn@4.24.1 add @nitroui/button
   ```

3. Import the copy relative to the file, like `import { Button } from "./ui/button"` in a file directly under `src/`.

## What to know

- A family pulls in the families it depends on automatically via public `registryDependencies` URLs. CloseButton also installs IconButton, Button and PressableFeedback (`INSTALL.md`).
- Keep a family's files together: its named parts and controller import each other.
- Review upstream changes against your edits with `npx shadcn@4.24.1 add https://nitroui.zietec.dev/r/button.json --diff`.
- The registry index is `https://nitroui.zietec.dev/r/registry.json`. In the kit repository it is built from `registry.json` by `packages/registry/build.mjs`, which rewrites relative imports to the package's public subpaths and `nitroui-kit/runtime/*` paths. That is the only place `runtime/*` imports belong.
- Copies carry the MIT license header.
