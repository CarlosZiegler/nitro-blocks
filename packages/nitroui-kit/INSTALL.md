# Install NitroUI Kit

Start with a standalone NitroUI 0.6.1 app and its Bun-based native toolchain. The package exports TypeScript for the NitroUI bundler. Use the same React 19.3.0, NitroUI core, renderer, glass and links 0.6.1, and `nitro-core@1.0.0-alpha.nightly.137.gd4793c40b8b8` that this release declares as peers. Add `nitro-ui-glass` and `nitro-links` directly to the app so NitroUI discovers both native modules. [Framework](https://nitro-ui.com) · [Framework source](https://github.com/margelo/nitro-ui)

## Install the package

Version 0.1.0 is available from this checkout. From the repository root, build a local tarball (set the destination to an existing directory):

```sh
pnpm install --frozen-lockfile
cd packages/nitroui-kit
npm pack --pack-destination /path/to/artifacts
```

From your app, install the archive and prepare the native modules:

```sh
pnpm add /path/to/artifacts/nitroui-kit-0.1.0.tgz nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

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

The registry copies controllers, parts, styles and component code to `src/ui/<family>/`. The app imports those files directly. The shared agent registry, tokens, theme context, semantics and native view registrations still come from the installed package.

**Local package resolution before publication.** The shadcn CLI asks the app's package manager to add the exact core version, even when a tarball is already installed. In a pnpm workspace, extract the tarball as a local workspace member. From the app workspace root:

```sh
mkdir -p vendor/kit
tar -xzf /path/to/artifacts/nitroui-kit-0.1.0.tgz -C vendor/kit --strip-components=1
```

Merge the following into the consumer's `pnpm-workspace.yaml`. Keep existing workspace globs. If your app is itself the workspace root, also set `ignoreWorkspaceRootCheck: true` so shadcn can add a direct app dependency there.

```yaml
packages:
  - vendor/kit
linkWorkspacePackages: true
preferWorkspacePackages: true
```

The example repository already contains the kit as a workspace member. For that layout use the same two workspace resolution settings. After a public package release, the exact version can resolve directly from npm.

**Start the registry.** From the kit repository root:

```sh
pnpm --filter component-registry build
python3 -m http.server 4173 --bind 127.0.0.1 --directory apps/site/public
```

**Configure the consumer.** Merge this top-level field into the app's `package.json`. The CLI uses this URL for dependent families, including when the first item is supplied by URL.

```json
{
  "registries": {
    "@kit": "http://localhost:4173/r/{name}.json"
  }
}
```

From the app directory:

```sh
npx shadcn@4.23.1 add http://localhost:4173/r/button.json
npx shadcn@4.23.1 add @kit/close-button
bun run nitro-ui prepare
pnpm run typecheck
```

Use `import { Button } from "./ui/button"` in a file directly under `src/`. CloseButton also installs IconButton, Button and PressableFeedback. Keep the files for a family together when using its named parts or controller. The universal installer works with the NitroUI tsconfig, without Tailwind, CSS, path aliases or a web scaffold. To review upstream changes against your edits, run `npx shadcn@4.23.1 add @kit/button --diff`.

The catalog lives at `/r/registry.json`. Its namespaced dependencies work wherever the static files are served. For an offline verification with warmed tool caches, see the distribution research report in the monorepo.

## License

The package and the source copied through the registry are available under the [MIT License](LICENSE), copyright © 2026 Carlos Ziegler. Registry files include the notice. The package also carries [Margelo’s separate MIT notice](LICENSE.nitro-ui-glass) for its native package layout.
