import { InputGroup, inputGroupPrimitive } from "../../src/components/input-group";

const api = inputGroupPrimitive.createApi();

<InputGroup.Root label="Price"><InputGroup.Prefix>$</InputGroup.Prefix><InputGroup.Input /></InputGroup.Root>;

// @ts-expect-error Style keys match the named parts.
<InputGroup.Root label="Name" styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<InputGroup.Root label="Name" variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<InputGroup.Root label="Name" size="xl" />;

// @ts-expect-error Source identifiers are typed.
api.current?.clear("touch");
