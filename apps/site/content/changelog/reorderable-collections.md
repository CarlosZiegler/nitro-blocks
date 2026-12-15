---
date: 2026-12-03T02:20:36+01:00
title: "Reorderable lists and grids"
tags: ["new-component"]
families: ["reorderable-list", "grid", "reorderable-grid"]
summary: "Grid recycles rows of tiles. ReorderableList and ReorderableGrid give drag, accessibility, and agent actions the same key-based move model so apps can persist the order consistently."
---

```tsx
import { Grid } from "nitro-blocks/grid";
import { Text } from "nitro-blocks/text";

<Grid.Root
  label="Swatches"
  items={[{ key: "Slate" }, { key: "Sand" }]}
  columns={2}
  itemHeight={72}
  renderItem={(item) => <Text>{item.key}</Text>}
/>;
```

[Build lists and grids](/docs/lists-and-grids/)
