---
date: 2026-12-03
title: "Currency amount entry"
tags: ["new-component"]
families: ["amount-field"]
summary: "Currency entry in integer minor units with quick amounts and limit feedback."
---

```tsx
import { AmountField } from "nitro-blocks/amount-field";

<AmountField.Root label="Transfer amount" currency="USD" limit={25000} quickAmounts={[2500, 5000]} />
```

[Read the AmountField documentation](/docs/components/amount-field/)
