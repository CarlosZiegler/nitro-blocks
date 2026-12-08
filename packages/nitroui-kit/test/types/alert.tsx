import { Alert, alertPrimitive, useAlertPart, type AlertProps } from "../../src/components/alert";

const api = alertPrimitive.createApi();

const customStyles = {
  root: ({ tokens, variant, state }) => ({
    style: { background: variant === "solid" ? tokens.colors[state.intent === "default" ? "default" : state.intent] : tokens.colors.surface },
  }),
  title: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
} satisfies AlertProps["styles"];

<Alert.Root
  title="Saved"
  description="Stored on this device."
  intent="success"
  variant="soft"
  live
  api={api}
  styles={customStyles}
  onClose={() => {}}
>
  <Alert.Indicator />
  <Alert.Title />
  <Alert.Description />
  <Alert.CloseButton />
</Alert.Root>;

// @ts-expect-error Alert intents are default, accent, success, warning and danger.
<Alert.Root title="Saved" intent="info" />;

// @ts-expect-error Alert variants are soft, solid and outline.
<Alert.Root title="Saved" variant="ghost" />;

// @ts-expect-error Styles keys must be valid Alert parts.
<Alert.Root title="Saved" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useAlertPart({ part: "title" }, "title");
  // @ts-expect-error Another family's part cannot attach to Alert.
  useAlertPart({ part: "editor" }, "title");
}

api.current?.dismiss("api");
// @ts-expect-error dismiss does not take a value argument.
api.current?.dismiss("api", 1);
