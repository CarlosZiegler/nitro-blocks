import {
  ToggleButton,
  toggleButtonGroupPrimitive,
  toggleButtonPrimitive,
  useToggleButtonPart,
  type ToggleButtonGroupStyles,
  type ToggleButtonProps,
} from "../../src/components/toggle-button";

const styles = {
  root: ({ tokens, state }) => ({ style: { background: state.pressed ? tokens.colors.accent : tokens.colors.default } }),
} satisfies ToggleButtonProps["styles"];
const groupStyles: ToggleButtonGroupStyles = {
  group: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
};

<ToggleButton.Root label="Favorite" icon="star" defaultPressed onPressedChange={(pressed) => !pressed} />;
<ToggleButton.Root label="Mute" icon="speaker.slash" iconOnly pressed={false} variant="outline" size="sm" styles={styles} />;
<ToggleButton.Group
  label="Text style"
  selectionMode="multiple"
  defaultValue={["bold"]}
  onValueChange={(value, details) => (value.length > 2 ? details.preventDefault() : undefined)}
  variant="glass"
  styles={groupStyles}
>
  <ToggleButton.Root value="bold" label="Bold" icon="bold" iconOnly />
  <ToggleButton.Root value="italic" label="Italic" icon="italic" iconOnly />
</ToggleButton.Group>;
<ToggleButton.Group label="Alignment" value={["left"]} disallowEmptySelection>
  <ToggleButton.Root value="left" label="Left">
    <ToggleButton.Icon symbol="text.alignleft" />
    <ToggleButton.Label part="label" />
  </ToggleButton.Root>
</ToggleButton.Group>;

const single = toggleButtonPrimitive.createApi();
single.current?.toggle("agent");
single.current?.setPressed(true);
const group = toggleButtonGroupPrimitive.createApi();
group.current?.toggle("bold", "user");
group.current?.select(["bold", "italic"]);

// @ts-expect-error A toggle needs a spoken name, also when it shows only an icon.
<ToggleButton.Root icon="star" iconOnly />;
// @ts-expect-error Toggle variants are default, outline and glass.
<ToggleButton.Root label="Favorite" variant="primary" />;
// @ts-expect-error The pressed state is a boolean.
<ToggleButton.Root label="Favorite" pressed="yes" />;
// @ts-expect-error Sizes are sm, md and lg.
<ToggleButton.Root label="Favorite" size="xl" />;
// @ts-expect-error Group styles accept only the group part.
<ToggleButton.Group label="Style" styles={{ label: () => ({}) }}><ToggleButton.Root label="Bold" /></ToggleButton.Group>;
// @ts-expect-error Selection modes are single and multiple.
<ToggleButton.Group label="Style" selectionMode="none"><ToggleButton.Root label="Bold" /></ToggleButton.Group>;
// @ts-expect-error A group value lists item keys.
<ToggleButton.Group label="Style" value="bold"><ToggleButton.Root label="Bold" /></ToggleButton.Group>;
// @ts-expect-error The group controller takes a key.
group.current?.toggle(1);
// @ts-expect-error select takes a list of keys.
group.current?.select("bold");
// @ts-expect-error setPressed takes a boolean.
single.current?.setPressed("on");

function CustomPart() {
  useToggleButtonPart({ part: "icon" }, "label");
  // @ts-expect-error Another family's part cannot attach.
  useToggleButtonPart({ part: "busyIndicator" }, "label");
}
