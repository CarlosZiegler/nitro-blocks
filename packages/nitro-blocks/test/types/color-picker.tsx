import {
  ColorPicker,
  colorPickerPrimitive,
  type ColorPickerProps,
} from "../../src/components/color-picker";

const styles = {
  value: ({ tokens, state }) => ({
    text: { color: state.disabled ? tokens.colors.muted : tokens.colors.foreground },
  }),
} satisfies ColorPickerProps["styles"];

const api = colorPickerPrimitive.createApi();
api.current?.setColor("#0054C6", "api");

<ColorPicker.Root
  label="Accent"
  defaultValue="#0054C6"
  supportsAlpha
  variant="outlined"
  size="lg"
  swatches={[{ value: "#0054C6", label: "Ocean" }]}
  api={api}
  styles={styles}
>
  <ColorPicker.Label />
  <ColorPicker.Value part="value" />
  <ColorPicker.Well />
  <ColorPicker.Swatches />
</ColorPicker.Root>;

// @ts-expect-error Color values are hex strings.
<ColorPicker.Root label="Accent" value={0x0054c6} />;
// @ts-expect-error ColorPicker variants are default | outlined.
<ColorPicker.Root label="Accent" variant="solid" />;
// @ts-expect-error ColorPicker sizes are sm | md | lg.
<ColorPicker.Root label="Accent" size="xl" />;
// @ts-expect-error Parts belong to ColorPicker.
<ColorPicker.Well part="thumb" />;
// @ts-expect-error Controller setColor expects a string.
api.current?.setColor(123);
