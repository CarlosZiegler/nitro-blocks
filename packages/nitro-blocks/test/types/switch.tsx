import { Switch, switchPrimitive, type SwitchProps } from "../../src/components/switch";

const styles = {
  control: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { color: tokens.colors[state.color] },
  }),
} satisfies SwitchProps["styles"];

const api = switchPrimitive.createApi();
api.current?.setChecked(true);
api.current?.toggle("api");

<Switch.Root
  label="Notifications"
  defaultValue={false}
  variant="tonal"
  color="success"
  api={api}
  styles={styles}
>
  <Switch.Control part="control" />
  <Switch.Label />
</Switch.Root>;

// @ts-expect-error Variants are specific to Switch.
<Switch.Root label="Notifications" variant="outline" />;
// @ts-expect-error Native parts are specific to Switch.
<Switch.Control part="editor" />;
// @ts-expect-error Checked values are typed.
<Switch.Root label="Notifications" value="checked" />;
// @ts-expect-error Intent colors are accent | success | danger.
<Switch.Root label="Notifications" color="warning" />;
// @ts-expect-error Controller setChecked requires boolean.
api.current?.setChecked("mixed");
