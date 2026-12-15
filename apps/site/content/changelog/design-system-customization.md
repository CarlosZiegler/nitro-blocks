---
date: 2026-12-03
title: Customize the whole design system
tags: [improvement]
families: []
summary: Set both palettes, fonts, density, motion, chart colors and component defaults in one theme. Explore Slate, Fintech and Editorial in the example app's Theme lab.
---

```ts
import { createTheme, themes } from "nitro-blocks/theme";

export const theme = createTheme({
  base: themes.fintech,
  radius: { field: 12 },
  components: { button: { parts: { root: { style: { cornerRadius: 10 } } } } },
});
```

[Design system & customization](/docs/theming/) · [Theme token reference](/docs/theme-tokens/)
