# Install NitroUI Kit

Start with a standalone NitroUI 0.6.1 app and its Bun-based native toolchain. The package exports TypeScript for the NitroUI bundler. Use the same React 19.3.0, NitroUI core, renderer, glass and links 0.6.1, and `nitro-core@1.0.0-alpha.nightly.137.gd4793c40b8b8` that this release declares as peers. Add `nitro-ui-glass` and `nitro-links` directly to the app so NitroUI discovers both native modules. [Framework](https://nitro-ui.com) · [Framework source](https://github.com/margelo/nitro-ui)

## Install the package

**Install `nitroui-kit` before running shadcn.** Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for the current package source.

For a release available on npm, remove any local resolution for the kit and run these commands in the app directory.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

### Unpublished versions

For an unpublished version, use the [GitHub repository](https://github.com/CarlosZiegler/nitro-ui-sdk) and a local tarball. From the directory containing your app, run the following commands. Skip this step if you already have the archive.

```sh
git clone https://github.com/CarlosZiegler/nitro-ui-sdk.git
(cd nitro-ui-sdk && pnpm install --frozen-lockfile && cd packages/nitroui-kit && npm pack)
```

From the app directory, copy the archive into `vendor/` and install it. **Keep the `resolutions` entry in `package.json`.** Even with a tarball installed, shadcn asks Bun to add `nitroui-kit@^0.1.0`. The resolution maps that request back to the same file.

```sh
mkdir -p vendor
cp ../nitro-ui-sdk/packages/nitroui-kit/nitroui-kit-0.1.0.tgz vendor/
npm pkg set resolutions.nitroui-kit=file:./vendor/nitroui-kit-0.1.0.tgz
bun add ./vendor/nitroui-kit-0.1.0.tgz nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

### Prepare the app

Rebuild the iOS or Android app after changing its native dependencies. The example inside this monorepo already depends on the package through the workspace. A prepared app can use all families through package exports:

```tsx
import { Button } from "nitroui-kit/button";
import { ThemeProvider } from "nitroui-kit/theme";

export function Save({ label, onSave }: { label: string; onSave(): void }) {
  return (
    <ThemeProvider scheme="light">
      <Button.Root label={label} onPress={onSave} />
    </ThemeProvider>
  );
}
```

Pass a localized label from the app. A single app-level theme provider can serve both packaged and app-owned families.

## Copy families you want to edit

After [installing the kit](#install-the-package), run the following commands from your app. Keep the local resolution for unpublished versions. The full URL needs no registry alias.

```sh
npx shadcn@4.24.1 add https://nitroui.zietec.dev/r/button.json
bun run nitro-ui prepare
```

You can edit the TSX files, controllers, primitives, variants and styles in `src/ui/<family>/`. Keep importing the native hosts, theme, semantics and shared agent registry from `nitroui-kit`. Registry items declare the kit and the dependencies their code uses. Related families resolve through their public URLs. For example, `close-button` also installs `icon-button`, `button` and `pressable-feedback`.

**Optional namespace alias.** To use short `@nitroui/<family>` names instead of full URLs, add a registry entry to `components.json` or `package.json`:

```json
{
  "registries": {
    "@nitroui": "https://nitroui.zietec.dev/r/{name}.json"
  }
}
```

From the app directory:

```sh
npx shadcn@4.24.1 add @nitroui/close-button
bun run nitro-ui prepare
bun run typecheck
```

Use `import { Button } from "./ui/button"` in a file directly under `src/`. Keep the files for a family together when using its named parts or controller. The universal installer works with the NitroUI tsconfig, without Tailwind, CSS, path aliases or a web scaffold. To review upstream changes against your edits, run `npx shadcn@4.24.1 add https://nitroui.zietec.dev/r/button.json --diff`.

The public catalog lives at `https://nitroui.zietec.dev/r/registry.json` and is regenerated at site build time via `pnpm --filter component-registry build`.

## License

The package and the source copied through the registry are available under the [MIT License](LICENSE), copyright © 2026 Carlos Ziegler. Registry files include the notice. The package also carries [Margelo’s separate MIT notice](LICENSE.nitro-ui-glass) for its native package layout.
