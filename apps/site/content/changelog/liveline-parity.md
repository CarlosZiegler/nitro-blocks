---
date: 2026-12-03T18:00:00+01:00
title: "LiveLine keeps its dot on the line"
tags: ["improvement"]
families: ["live-line"]
summary: "The live dot is now drawn exactly where the line ends, in every frame. The line scrolls with the clock, values can carry their own times, and LiveLine adds momentum arrows, a value badge, time windows, scrubbing, a reference line, several series, and loading, empty and paused states."
---

```tsx
import { LiveLine, useLiveStream } from "nitro-blocks/live-line";

export function Price() {
  const stream = useLiveStream(1200);
  return (
    <LiveLine.Root
      label="Price"
      stream={stream}
      windows={[{ label: "1m", seconds: 60 }, { label: "5m", seconds: 300 }]}
      momentum
    />
  );
}
```

[Stream live values](/docs/components/live-line/)
