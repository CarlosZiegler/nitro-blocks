---
date: 2026-12-15T14:43:29Z
title: "Nitro Blocks 0.1.0 on npm"
tags: ["improvement"]
families: []
summary: "Install `nitro-blocks` directly from npm in a NitroUI 0.6.1 app. All 89 component families are available through package imports."
---

If you installed a local build with Bun, run `npm pkg delete resolutions.nitro-blocks` before switching to npm.

```sh
bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

Rebuild the native app. To edit a family’s source, [copy it with shadcn](/docs/installation/#add-with-shadcn).

[Installation](/docs/installation/) · [npm](https://www.npmjs.com/package/nitro-blocks/v/0.1.0)
