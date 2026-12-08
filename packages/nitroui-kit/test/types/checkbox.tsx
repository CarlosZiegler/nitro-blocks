import { Checkbox, checkboxPrimitive, type CheckboxProps } from "../../src/components/checkbox";

const styles = {
  control: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { color: tokens.colors[state.color] },
  }),
} satisfies CheckboxProps["styles"];

const api = checkboxPrimitive.createApi();
api.current?.setChecked("mixed");
api.current?.toggle("api");

<Checkbox.Root
  label="Include archived"
  defaultValue={"mixed"}
  variant="mixed"
  size="lg"
  color="success"
  api={api}
  styles={styles}
>
  <Checkbox.Control part="control" />
  <Checkbox.Label />
</Checkbox.Root>;

// @ts-expect-error Variants are specific to Checkbox.
<Checkbox.Root label="Include archived" variant="outline" />;
// @ts-expect-error Native parts are specific to Checkbox.
<Checkbox.Control part="editor" />;
// @ts-expect-error Checked values are typed.
<Checkbox.Root label="Include archived" value="checked" />;
// @ts-expect-error Sizes are sm | md | lg.
<Checkbox.Root label="Include archived" size="xl" />;
// @ts-expect-error Intent colors are accent | success | danger.
<Checkbox.Root label="Include archived" color="warning" />;
// @ts-expect-error Controller setChecked requires CheckboxValue.
api.current?.setChecked("yes");
