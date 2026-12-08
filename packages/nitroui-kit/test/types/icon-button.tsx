import {
  IconButton,
  iconButtonPrimitive,
  useIconButtonPart,
  type IconButtonProps,
} from "../../src/components/icon-button";

const customStyles = {
  icon: ({ tokens, variant, size, state }) => ({
    layout: { width: size === "lg" ? 52 : 40 },
    style: { opacity: state.busy ? 0 : 1 },
    text: { color: variant === "danger" ? tokens.colors.danger : tokens.colors.foreground },
  }),
  root: ({ tokens, state }) => ({
    style: { cornerRadius: state.shape === "circle" ? 999 : tokens.radius.control },
  }),
} satisfies IconButtonProps["styles"];

<IconButton.Root label="Delete draft" variant="danger" size="sm" icon="trash" onPress={() => {}} />;
<IconButton.Root label="Filters" variant="glass" shape="rounded" icon="line.3.horizontal.decrease" onPress={() => {}} />;
<IconButton.Root
  label="Refresh"
  busy
  busyLabel="Refreshing"
  styles={customStyles}
  onPress={() => {}}
>
  <IconButton.Icon part="icon">{({ color, size }) => `${color}${size}`}</IconButton.Icon>
  <IconButton.BusyIndicator />
</IconButton.Root>;

// @ts-expect-error A glyph has no text, so the action needs a spoken name.
<IconButton.Root icon="x" onPress={() => {}} />;
// @ts-expect-error An icon button draws a glyph or its own parts.
<IconButton.Root label="Delete" onPress={() => {}} />;
// @ts-expect-error The glyph and custom parts are alternatives.
<IconButton.Root label="Delete" icon="x" onPress={() => {}}>
  <IconButton.Icon>x</IconButton.Icon>
</IconButton.Root>;
// @ts-expect-error IconButton variants exclude the text-only outline and danger-soft looks.
<IconButton.Root label="Delete" icon="x" variant="outline" onPress={() => {}} />;
// @ts-expect-error The old destructive variant is now `danger`.
<IconButton.Root label="Delete" icon="x" variant="destructive" onPress={() => {}} />;
// @ts-expect-error Shapes are circle and rounded.
<IconButton.Root label="Delete" icon="x" shape="square" onPress={() => {}} />;
// @ts-expect-error Styles use the same named parts.
<IconButton.Root label="Delete" icon="x" onPress={() => {}} styles={{ label: () => ({}) }} />;

function CustomPart() {
  useIconButtonPart({ part: "busyIndicator" }, "icon");
  // @ts-expect-error Another family's part cannot attach.
  useIconButtonPart({ part: "label" }, "icon");
}

const api = iconButtonPrimitive.createApi();
api.current?.press("agent");
// @ts-expect-error The controller takes an action source.
api.current?.press("touch");

// @ts-expect-error Icon buttons have sizes sm, md and lg.
<IconButton.Root label="Delete" icon="trash" size="xl" onPress={() => {}} />;
