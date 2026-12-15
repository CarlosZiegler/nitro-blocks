---
date: 2026-12-03T21:30:00+01:00
title: "Press feedback you can see"
tags: ["improvement"]
families: ["pressable-feedback", "button", "accordion", "list-row"]
summary: "Solid buttons now tint under the finger as they scale, rows and accordion triggers tint behind steady text instead of dimming it, and even the quickest tap in a scroll view shows its press."
---

```tsx
import { Semantics } from "nitro-blocks/semantics";

<Semantics role="button" label="Shipping" onActivate={() => {}} pressLook="highlight" />;
```

[Read about press feedback](/docs/motion-and-feel/#press-feedback)
