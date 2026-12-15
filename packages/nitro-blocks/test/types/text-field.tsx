import {
  TextField,
  textFieldPrimitive,
  useTextFieldPart,
  type TextFieldProps,
} from "../../src/components/text-field";

const customStyles = {
  editor: ({ tokens, variant, size, state }) => ({
    layout: { minHeight: size === "lg" ? 60 : 48, borderWidth: variant === "filled" ? 0 : 2 },
    style: { borderColor: state.focused ? tokens.colors.focus : tokens.colors.border },
    text: { color: state.invalid ? tokens.colors.danger : tokens.colors.fieldForeground },
  }),
} satisfies TextFieldProps["styles"];

const api = textFieldPrimitive.createApi();
api.current?.setValue("Ada", "api");

<TextField.Root
  label="Email"
  variant="filled"
  size="sm"
  keyboard="email"
  contentType="username"
  autocapitalize="none"
  returnKey="next"
  api={api}
  styles={customStyles}
  onSubmit={(value, details) => details.source === "agent" && value.length}
>
  <TextField.Label part="label" />
  <TextField.Editor>
    <TextField.Clear label="Clear email" />
  </TextField.Editor>
  <TextField.Error>Enter a valid email</TextField.Error>
</TextField.Root>;

// @ts-expect-error A text field needs a label for its accessible name.
<TextField.Root placeholder="Email" />;
// @ts-expect-error TextField variants are explicit.
<TextField.Root label="Email" variant="plain" />;
// @ts-expect-error TextField has three sizes.
<TextField.Root label="Email" size="xl" />;
// @ts-expect-error Keyboards are a closed set.
<TextField.Root label="Email" keyboard="emoji" />;
// @ts-expect-error Passwords belong in SecureField.
<TextField.Root label="Password" contentType="current-password" />;
// @ts-expect-error The clear button needs a localized name.
<TextField.Clear />;
// @ts-expect-error Styles use the same named parts.
<TextField.Root label="Email" styles={{ counter: () => ({}) }} />;
// @ts-expect-error The value is text.
api.current?.setValue(42);

function CustomPart() {
  useTextFieldPart({ part: "clear" }, "label");
  // @ts-expect-error Another family's part cannot attach.
  useTextFieldPart({ part: "counter" }, "label");
}
