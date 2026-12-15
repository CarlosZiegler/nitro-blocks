---
date: 2026-12-03T15:05:00+01:00
title: "Swipe actions for any row"
tags: ["new-component"]
families: ["swipe-actions"]
summary: "SwipeActions wraps ListRow or any custom row with native leading and trailing trays, rubber-band overshoot, full-swipe threshold haptics, single-open-row coordination, scroll-to-close, RTL mirroring, smooth destructive collapse, and VoiceOver/TalkBack custom actions."
---

```tsx
import { ListRow } from "nitro-blocks/list-row";
import { SwipeActions } from "nitro-blocks/swipe-actions";

<SwipeActions.Group>
  <SwipeActions.Root
    label="Weekly design review"
    leading={[{ id: "read", label: "Read", icon: "envelope.open", tone: "accent" }]}
    trailing={[{ id: "delete", label: "Delete", icon: "trash", destructive: true }]}
  >
    <ListRow.Root itemKey="m1" label="Maya Chen" description="Weekly design review" />
  </SwipeActions.Root>
</SwipeActions.Group>;
```

[Read the SwipeActions docs](/docs/components/swipe-actions/)
