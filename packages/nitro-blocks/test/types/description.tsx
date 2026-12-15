import { Description, descriptionPrimitive } from "../../src/components/description";

const api = descriptionPrimitive.createApi();

<Description.Root disabled>Shown on receipts.</Description.Root>;

// @ts-expect-error Style keys match the named parts.
<Description.Root styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<Description.Root variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<Description.Root size="xl" />;

// @ts-expect-error Helper text uses a dedicated text prop.
<Description.Root>{42}</Description.Root>;

// @ts-expect-error A description has no controller actions.
api.current?.clear();
