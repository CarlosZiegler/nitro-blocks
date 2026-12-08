import { Input, inputPrimitive } from "../../src/components/input";

const api = inputPrimitive.createApi();

<Input.Root label="Name" variant="filled" size="sm"><Input.Editor /></Input.Root>;

// @ts-expect-error Style keys match the named parts.
<Input.Root label="Name" styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<Input.Root label="Name" variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<Input.Root label="Name" size="xl" />;

// @ts-expect-error A native editor needs an accessible label.
<Input.Root />;

// @ts-expect-error Text values are strings.
api.current?.setValue(12);
