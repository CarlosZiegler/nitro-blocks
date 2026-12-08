import { InputOTP, inputOTPPrimitive } from "../../src/components/input-otp";

const api = inputOTPPrimitive.createApi();

<InputOTP.Root label="Access code, 4 digits" length={4} size="lg" />;

// @ts-expect-error Style keys match the named parts.
<InputOTP.Root label="Name" styles={{ unknown: () => ({}) }} />;

// @ts-expect-error Variants are closed.
<InputOTP.Root label="Name" variant="unsupported" />;

// @ts-expect-error Sizes are closed.
<InputOTP.Root label="Name" size="xl" />;

// @ts-expect-error A one-time code is a string.
api.current?.setValue(1234);

// @ts-expect-error A slot requires an index.
<InputOTP.Slot />;
