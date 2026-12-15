---
date: 2026-12-03T14:00:00+01:00
title: "A persistent sheet over live content"
tags: ["new-component"]
families: ["persistent-sheet"]
summary: "Keep a map or canvas usable behind a sheet that rests at peek, half or full height. The drag, the springs, the hand-off to the inner list and the controls that ride up with the sheet all run natively, and the tab bar below stays in place."
---

```tsx
import { PersistentSheet } from "nitro-blocks/persistent-sheet";

<PersistentSheet.Root
  label="Places"
  handleLabel="Sheet grabber"
  detentLabels={["Collapsed", "Half height", "Full height"]}
  expandLabel="Expand sheet"
  collapseLabel="Collapse sheet"
>
  <PersistentSheet.Content>
    <PersistentSheet.Handle />
    <PersistentSheet.Title>Places nearby</PersistentSheet.Title>
  </PersistentSheet.Content>
</PersistentSheet.Root>;
```

[Read the PersistentSheet guide](/docs/components/persistent-sheet/)
