---
date: 2026-12-04T02:00:00+01:00
title: "Suggestions as you type"
tags: ["new-component"]
families: ["autocomplete"]
summary: "Autocomplete filters local items or loads results as you type. It supports single and multiple selection."
---

```tsx
import { Autocomplete } from "nitro-blocks/autocomplete";

<Autocomplete.Root
  label="City"
  items={[{ key: "berlin", label: "Berlin" }]}
  clearLabel="Clear"
  loadingLabel="Loading"
  emptyLabel="No results"
  errorLabel="Could not load cities"
  resultsLabel={(count) => `${count} cities`}
/>;
```

[Autocomplete](/docs/components/autocomplete/)
