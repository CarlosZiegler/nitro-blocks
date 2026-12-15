---
date: 2026-12-03T20:12:00+01:00
title: "Event logs and milestone trackers"
tags: ["new-component"]
families: ["timeline"]
summary: "A vertical event log or a horizontal milestone tracker, with the current step pulsing until it is completed."
---

```tsx
import { Timeline } from "nitro-blocks/timeline";

export function DeliveryStatus() {
  return (
    <Timeline.Root
      label="Delivery"
      items={[
        { id: "order", title: "Order placed", status: "done" },
        { id: "delivery", title: "Out for delivery", status: "current" },
      ]}
    />
  );
}
```

[See the timeline](/docs/components/timeline/)
