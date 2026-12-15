---
date: 2026-12-03
title: "Slide to confirm"
tags: ["new-component"]
families: ["slide-to-confirm"]
summary: "A native swipe to commit with threshold feedback and accessible activation."
---

```tsx
import { SlideToConfirm } from "nitro-blocks/slide-to-confirm";

<SlideToConfirm.Root label="Slide to send" hint="Double-tap to send"
  pendingLabel="Sending" successLabel="Sent" errorLabel="Try again" onConfirm={() => true} />
```

[Read the SlideToConfirm documentation](/docs/components/slide-to-confirm/)
