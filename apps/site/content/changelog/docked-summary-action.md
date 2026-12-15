---
date: 2026-12-03T20:11:00+01:00
title: "A docked summary and primary action"
tags: ["new-component"]
families: ["bottom-action-bar"]
summary: "A bar at the bottom shows the price and the primary action, and turns to glass only when content scrolls under it."
---

```tsx
import { BottomActionBar } from "nitro-blocks/bottom-action-bar";

<BottomActionBar.Root label="Plan" price="Yearly" actionLabel="Continue" onAction={() => {}} />;
```

[See the bottom action bar](/docs/components/bottom-action-bar/)
