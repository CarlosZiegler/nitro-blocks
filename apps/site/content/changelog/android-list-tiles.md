---
date: 2026-12-03T21:30:00+01:00
title: "No blank list tiles on Android"
tags: ["fix"]
families: ["list-row"]
summary: "A ListGroup row whose SF Symbol has no Android glyph used to draw an empty colored square. It now shows no tile, and iconFallback lets the row draw your own image instead."
---

```tsx
import { ListGroup } from "nitro-blocks/list-row";
import wifi from "./icons/wifi.svg";

<ListGroup.Item itemKey="wifi" label="Wi-Fi" icon="wifi" iconFallback={wifi} />;
```

[Browse the icon catalog](/docs/icons/)
