import { SearchField, searchFieldPrimitive } from "../../src/components/search-field";

const api = searchFieldPrimitive.createApi();

<SearchField.Root label="Catalog" clearLabel="Clear search" variant="glass" />;

// @ts-expect-error Style keys match the named parts.
<SearchField.Root label="Name" clearLabel="Clear" styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<SearchField.Root label="Name" clearLabel="Clear" variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<SearchField.Root label="Name" clearLabel="Clear" size="xl" />;

// @ts-expect-error A clear action needs a localized label.
<SearchField.Root label="Catalog" />;

// @ts-expect-error Cancel uses an action source.
api.current?.cancel("keyboard");
