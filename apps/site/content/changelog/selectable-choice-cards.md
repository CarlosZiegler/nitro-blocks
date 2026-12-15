---
date: 2026-12-03T20:10:00+01:00
title: "Selectable choice cards"
tags: ["new-component"]
families: ["choice-card"]
summary: "Large cards select one plan or several add-ons, with a price, a badge, and a detail that expands when the card is selected."
---

```tsx
import { ChoiceCard } from "nitro-blocks/choice-card";

export function PlanPicker() {
  return (
    <ChoiceCard.Root
      label="Plan"
      defaultValue={["yearly"]}
      items={[
        { value: "monthly", title: "Monthly", price: "$12" },
        { value: "yearly", title: "Yearly", price: "$96" },
      ]}
    />
  );
}
```

[See choice cards](/docs/components/choice-card/)
