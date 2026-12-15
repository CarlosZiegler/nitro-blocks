---
date: 2026-12-03
title: "Receipt summaries"
tags: ["new-component"]
families: ["summary-list"]
summary: "Receipt rows with totals, discounts, information and expandable groups."
---

```tsx
import { SummaryList } from "nitro-blocks/summary-list";

<SummaryList.Root label="Receipt" items={[{ id: "total", label: "Total", value: "$125.00", kind: "total" }]} />
```

[Read the SummaryList documentation](/docs/components/summary-list/)
