---
date: 2026-12-05T18:00:00+01:00
title: "Skeleton pulses, and AutoSkeleton traces content"
tags: ["improvement"]
families: ["skeleton"]
summary: "Placeholders breathe with an opacity pulse. The highlight sweep remains optional, and AutoSkeleton draws bones from the content it wraps."
---

Skeleton now pulses by default. Pass `animation="shimmer"` for the previous highlight sweep. `AutoSkeleton` covers real content with bones that follow its text, images, and short controls.

```tsx
import { AutoSkeleton } from "nitro-blocks/skeleton";

function ProfileCard() {
  return <></>;
}

<AutoSkeleton label="Loading profile" loading>
  <ProfileCard />
</AutoSkeleton>
```

[Skeleton](/docs/components/skeleton/)
