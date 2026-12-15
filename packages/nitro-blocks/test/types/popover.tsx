import { Popover, popoverPrimitive } from "../../src/components/popover";

export const popover = <Popover.Root label="Details" title="Shipping" arrow="up" size="sm" />;
// @ts-expect-error Arrow direction must match a platform direction.
export const badArrow = <Popover.Root label="Details" title="Shipping" arrow="back" />;
// @ts-expect-error Popover sizes are sm, md and lg.
export const badSize = <Popover.Root label="Details" title="Shipping" size="system" />;
// @ts-expect-error Only parts from Popover can be attached.
export const badPart = <Popover.Content part="picker" />;
const api = popoverPrimitive.createApi();
// @ts-expect-error Close only accepts an action source.
api.current?.close("outside");
