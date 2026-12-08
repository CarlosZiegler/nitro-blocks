import { Button, buttonPrimitive, useButtonPart, type ButtonProps } from "../../src/components/button";

const customStyles = {
  label: ({ tokens, variant, size, state }) => ({
    layout: { padding: size === "sm" ? tokens.spacing.sm : tokens.spacing.md },
    style: { opacity: state.busy ? 0.5 : 1 },
    text: { color: variant === "primary" ? tokens.colors.accentForeground : tokens.colors.foreground },
  }),
} satisfies ButtonProps["styles"];

<Button.Root label="Save" variant="secondary" size="sm" onPress={() => {}} styles={customStyles}>
  <Button.Label part="label">Save</Button.Label>
</Button.Root>;

<Button.Root label="Save" haptic="medium" onPress={async () => {}}>
  <Button.BusyIndicator />
  <Button.Label>Save</Button.Label>
</Button.Root>;
<Button.Root label="Save" haptic="none" onPress={(details) => details.preventDefault()} />;
<Button.Root label="New note" icon="plus" trailingIcon="chevron.right" fullWidth onPress={() => {}} />;
<Button.Root label="Share" variant="glass-prominent" onPress={() => {}}>
  <Button.Leading symbol="square.and.arrow.up" />
  <Button.Label />
  <Button.Trailing>{null}</Button.Trailing>
</Button.Root>;
for (const variant of [
  "primary",
  "secondary",
  "tertiary",
  "outline",
  "ghost",
  "danger",
  "danger-soft",
  "glass",
  "glass-prominent",
] as const) {
  <Button.Root label="Save" variant={variant} onPress={() => {}} />;
}

// @ts-expect-error Haptic styles are a closed set.
<Button.Root label="Save" haptic="rumble" onPress={() => {}} />;
// @ts-expect-error Button variants name intent; looks such as "filled" are not variants.
<Button.Root label="Save" variant="filled" onPress={() => {}} />;
// @ts-expect-error The old destructive variant is now `danger`.
<Button.Root label="Delete" variant="destructive" onPress={() => {}} />;
// @ts-expect-error Sizes are sm, md and lg.
<Button.Root label="Save" size="xl" onPress={() => {}} />;
// @ts-expect-error Every button needs a spoken name.
<Button.Root onPress={() => {}} />;
// @ts-expect-error A button does something.
<Button.Root label="Save" />;
// @ts-expect-error Icons are SF Symbol names.
<Button.Root label="Save" icon={42} onPress={() => {}} />;
// @ts-expect-error Custom parts must belong to this family.
<Button.Label part="wrong">Save</Button.Label>;
// @ts-expect-error Styles use the same named parts.
<Button.Root label="Save" onPress={() => {}} styles={{ wrong: () => ({}) }} />;
<Button.Root
  label="Save"
  onPress={() => {}}
  // @ts-expect-error Nitro typography requires a numeric font size.
  styles={{ label: () => ({ text: { fontSize: "16px" } }) }}
/>;

function CustomPart() {
  useButtonPart({ part: "trailing" }, "label");
  // @ts-expect-error Another family's part cannot attach.
  useButtonPart({ part: "editor" }, "label");
}

const api = buttonPrimitive.createApi();
api.current?.press("agent");
// @ts-expect-error The controller takes an action source.
api.current?.press("touch");
