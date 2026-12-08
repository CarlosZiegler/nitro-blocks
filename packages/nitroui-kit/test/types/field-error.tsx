import { FieldError, fieldErrorPrimitive } from "../../src/components/field-error";

const api = fieldErrorPrimitive.createApi();

<FieldError.Root announce={false}>Enter a valid address.</FieldError.Root>;

// @ts-expect-error Style keys match the named parts.
<FieldError.Root styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<FieldError.Root variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<FieldError.Root size="xl" />;

// @ts-expect-error The announce option is boolean.
<FieldError.Root announce="yes">Required</FieldError.Root>;

// @ts-expect-error An alert has no controller actions.
api.current?.dismiss();
