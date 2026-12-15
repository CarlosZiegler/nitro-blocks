---
date: 2026-12-03T15:00:00+01:00
title: "Dialog overlay that stays in place"
tags: ["fix", "improvement"]
families: ["dialog", "action-sheet", "popover"]
summary: "The custom Dialog's overlay no longer slides with the panel: it fades in place on the same spring, and a close during the entrance reverses smoothly. The overlay can now dim, blur or stay clear, a tap on it can close the dialog, and visibility changes report a `reason`."
---

```tsx
import { Dialog } from "nitro-blocks/dialog";

<Dialog.Root label="Review draft" title="Ready to save?" cancelLabel="Close" variant="custom"
  overlay="blur" dismissOnOverlayPress />;
```

[Read the Dialog overlay options](/docs/components/dialog/#overlay)
