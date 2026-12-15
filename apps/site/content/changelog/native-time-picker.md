---
date: 2026-12-03
title: "Native TimePicker"
tags: ["new-component"]
families: ["time-picker"]
summary: "Choose a time in a field, a compact control, wheels, or inline. Set an hour cycle, minute interval and inclusive bounds, and show a seconds wheel when needed."
---

```tsx
import { TimePicker, civilTime } from "nitro-blocks/time-picker";

<TimePicker.Root label="Opening time" placeholder="Choose a time" confirmLabel="Done"
  cancelLabel="Cancel" minuteInterval={15} minimum={civilTime("08:07")} />;
```

[Explore the time picker](/docs/components/time-picker/)
