---
date: 2026-12-03
title: "Data tables"
tags: ["new-component"]
families: ["data-table"]
summary: "Sortable, selectable tables with recycled native rows, pagination and a card layout for narrow screens."
---

```tsx
import { DataTable, type DataTableProps } from "nitro-blocks/data-table";

type Order = { id: string };

export function Orders(props: Pick<DataTableProps<Order>, "labels" | "rows" | "columns">) {
  return <DataTable.Root label="Orders" {...props} rowKey={(order) => order.id} />;
}
```

[Read the DataTable documentation](/docs/components/data-table/)
