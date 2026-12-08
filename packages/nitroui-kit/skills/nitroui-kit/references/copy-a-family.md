# Copy a family's source into the app

The kit ships a [shadcn](https://ui.shadcn.com) registry. Copying a family writes its controller, parts, styles and component code to the app's `src/ui/<slug>/`, so you can edit them. The copies still import the shared agent registry, tokens, theme, semantics and native view registrations from the installed package, so the package stays installed and `ThemeProvider` still comes from `nitroui-kit/theme`.

Copy a family only when the task needs to change its code. To change only how it looks, use its `styles` prop; to change its theme, use `createTokens`.

## Steps

1. The package must be installed first (`INSTALL.md`). Before the kit is published to npm, shadcn asks the package manager for the exact kit version. Make the tarball a local workspace member as `INSTALL.md` describes ("Local package resolution before publication").
2. Map the registry in the app's `package.json`. From the public site:

   ```json
   {
     "registries": {
       "@kit": "https://nitroui.zietec.dev/r/{name}.json"
     }
   }
   ```

   `INSTALL.md` shows how to serve the registry locally from a checkout of the kit instead.
3. From the app directory, add families by name and prepare native code:

   ```sh
   npx shadcn@4.23.1 add @kit/button
   bun run nitro-ui prepare
   ```

4. Import the copy relative to the file, like `import { Button } from "./ui/button"` in a file directly under `src/`.

## What to know

- A family pulls in the families it depends on. CloseButton also installs IconButton, Button and PressableFeedback (`INSTALL.md`).
- Keep a family's files together: its named parts and controller import each other.
- Review upstream changes against your edits with `npx shadcn@4.23.1 add @kit/button --diff`.
- The registry index is `https://nitroui.zietec.dev/r/registry.json`. In the kit repository it is built from `registry.json` by `packages/registry/build.mjs`, which rewrites relative imports to the package's public subpaths and `nitroui-kit/runtime/*` paths. That is the only place `runtime/*` imports belong.
- Copies carry the MIT license header.
