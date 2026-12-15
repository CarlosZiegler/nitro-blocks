---
date: 2026-12-03
title: "DateRangePicker for stays and periods"
tags: ["new-component"]
families: ["date-range-picker"]
summary: "Pick a date range in place or in a native bottom sheet. Add presets and minimum or maximum stays, and keep disabled dates out of the selected range."
---

```tsx
import { DateRangePicker } from "nitro-blocks/date-range-picker";

<DateRangePicker.Root label="Trip dates" placeholder="Choose dates" startLabel="Departure"
  endLabel="Return" confirmLabel="Save" cancelLabel="Close" minNights={2} />;
```

[Explore the date range picker](/docs/components/date-range-picker/)
