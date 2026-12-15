---
date: 2026-12-03T01:19:45+01:00
title: "Shared motion and press feedback"
tags: ["improvement"]
families: ["pressable-feedback"]
summary: "Shared motion tokens give custom controls consistent timing. Press feedback stays in the native host, and Reduce Motion shortens or removes decorative movement."
---

```ts
import { motionDuration, useTheme } from "nitro-blocks/theme";

export function useExitDuration() {
  return motionDuration(useTheme(), "exit");
}
```

[Use the motion tokens](/docs/motion-and-feel/)
