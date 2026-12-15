---
date: 2026-12-03
title: "Reversible exchange quotes"
tags: ["new-component"]
families: ["exchange-pair"]
summary: "Two currency amounts with a reversible quote and localized rate."
---

```tsx
import { ExchangePair } from "nitro-blocks/exchange-pair";

<ExchangePair.Root from={{ currency: "USD", minorUnits: 20000 }}
  to={{ currency: "EUR", minorUnits: 17240 }} fromLabel="From" toLabel="To"
  swapLabel="Swap currencies" rate="1 USD = 0.862 EUR" reverseRate="1 EUR = 1.160 USD" />
```

[Read the ExchangePair documentation](/docs/components/exchange-pair/)
