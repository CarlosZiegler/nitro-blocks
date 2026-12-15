---
date: 2026-12-03
title: "Recycled transaction history"
tags: ["new-component"]
families: ["activity-list"]
summary: "Recycled transaction rows with pinned date sections and foreign exchange amounts."
---

```tsx
import { ActivityList } from "nitro-blocks/activity-list";

<ActivityList.Root label="Transactions" sections={[{
  id: "today", label: "Today", items: [
    { id: "bakery", title: "Juniper Bakery", amount: { currency: "USD", minorUnits: -1860 } },
  ],
}]} emptyLabel="No activity" layout={{ height: 300 }} />
```

[Read the ActivityList documentation](/docs/components/activity-list/)
