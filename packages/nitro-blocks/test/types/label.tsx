import { Label, labelPrimitive } from "../../src/components/label";

const api = labelPrimitive.createApi();

<Label.Root required styles={{ text: ({ state }) => ({ text: { fontWeight: state.required ? "bold" : "regular" } }) }}>Name</Label.Root>;

// @ts-expect-error Style keys match the named parts.
<Label.Root styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<Label.Root variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<Label.Root size="xl" />;

// @ts-expect-error The label has no controller actions.
api.current?.press();
