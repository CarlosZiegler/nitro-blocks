---
date: 2026-12-03T15:06:00+01:00
title: "Range slider with live histogram"
tags: ["new-component"]
families: ["range-slider"]
summary: "RangeSlider pairs two non-crossing thumbs with an optional live-coloured histogram drawn natively behind the track, two-way synced minimum and maximum numeric fields, open-ended max formatting such as 1400+, haptic step ticks, and one adjustable accessibility element per thumb."
---

```tsx
import { RangeSlider } from "nitro-blocks/range-slider";

<RangeSlider.Root
  label="Price range"
  min={0}
  max={1400}
  step={20}
  minDistance={60}
  defaultValue={[180, 1400]}
  openEndedMax
  prefix="$"
  histogram={[4, 12, 24, 38, 30, 18, 8]}
  showFields
/>;
```

[Read the RangeSlider docs](/docs/components/range-slider/)
