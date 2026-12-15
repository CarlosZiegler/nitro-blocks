import {
  FloatingActionButton,
  floatingActionButtonPrimitive,
  useFloatingActionButtonPart,
  type FloatingActionButtonProps,
} from "../../src/components/floating-action-button";

const styles = {
  root: ({ tokens, state }) => ({ layout: { paddingHorizontal: state.extended ? tokens.spacing.xxl : 0 } }),
} satisfies FloatingActionButtonProps["styles"];

<FloatingActionButton.Root label="New message" icon="square.and.pencil" onPress={() => {}} />;
<FloatingActionButton.Root label="Compose" icon="plus" extended variant="primary" size="lg" styles={styles} onPress={async () => {}} />;
<FloatingActionButton.Root label="Add" icon={({ color, size }) => `${color}${size}`} variant="glass" size="sm" onPress={() => {}} />;

// @ts-expect-error A floating action needs a spoken name.
<FloatingActionButton.Root icon="plus" onPress={() => {}} />;
// @ts-expect-error A floating action draws a glyph.
<FloatingActionButton.Root label="Add" onPress={() => {}} />;
// @ts-expect-error Variants are glass-prominent, glass, primary and secondary.
<FloatingActionButton.Root label="Add" icon="plus" variant="ghost" onPress={() => {}} />;
// @ts-expect-error Sizes are sm, md and lg.
<FloatingActionButton.Root label="Add" icon="plus" size="xl" onPress={() => {}} />;

function CustomPart() {
  useFloatingActionButtonPart({ part: "label" }, "icon");
  // @ts-expect-error Another family's part cannot attach.
  useFloatingActionButtonPart({ part: "leading" }, "icon");
}

const api = floatingActionButtonPrimitive.createApi();
api.current?.press("agent");
// @ts-expect-error The controller takes an action source.
api.current?.press("touch");
