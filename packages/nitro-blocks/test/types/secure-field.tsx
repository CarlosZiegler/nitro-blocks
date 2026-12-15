import { SecureField, secureFieldPrimitive } from "../../src/components/secure-field";

const api = secureFieldPrimitive.createApi();
api.current?.focus("api");

<SecureField.Root
  label="New password"
  passwordKind="new-password"
  passwordRules="minlength: 12; required: digit;"
  error="Use at least 12 characters"
  api={api}
  onSubmit={(value, details) => details.source === "user" && value.length}
  styles={{ editor: ({ state }) => ({ style: { opacity: state.focused ? 1 : 0.9 } }) }}
/>;

// @ts-expect-error SecureField uses field sizes.
<SecureField.Root label="Password" size="xl" />;

// @ts-expect-error SecureField uses field appearance variants.
<SecureField.Root label="Password" variant="plain" />;

// @ts-expect-error A secret is never written through the controller.
api.current?.setValue("sample");

// @ts-expect-error A secure field needs a label for its accessible name.
<SecureField.Root placeholder="Password" />;
