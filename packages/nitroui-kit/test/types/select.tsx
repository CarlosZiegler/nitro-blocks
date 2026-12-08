import { Select, selectPrimitive } from "../../src/components/select";

export const selectTrigger = <Select.Trigger part="trigger" />;
const api = selectPrimitive.createApi();

// @ts-expect-error Selection is keyed by string.
api.current?.select(42);

const required = { label: "Priority", placeholder: "Choose", doneLabel: "Done", cancelLabel: "Cancel", items: [] };
// @ts-expect-error Select only supports field and compact variants.
export const badSelectVariant = <Select.Root {...required} variant="inline" />;
// @ts-expect-error Select sizes are sm, md and lg.
export const badSelectSize = <Select.Root {...required} size="normal" />;
// @ts-expect-error Select has no submit part.
export const badSelectPart = <Select.Trigger part="submit" />;
