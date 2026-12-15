import { Text } from "nitro-ui-renderer";
import {
  GlassSurface,
  Toolbar,
  useToolbarPart,
  type ToolbarProps,
} from "../../src/components/glass-surface";

const customStyles = {
  title: ({ tokens, variant, size, state }) => ({
    layout: { padding: size === "sm" ? tokens.spacing.sm : tokens.spacing.md },
    style: { opacity: state.glass ? 1 : 0.9 },
    text: { color: variant === "solid" ? tokens.colors.foreground : tokens.colors.muted },
  }),
} satisfies ToolbarProps["styles"];

<Toolbar.Root variant="regular" size="md" styles={customStyles}>
  <Toolbar.Leading>
    <Toolbar.Action symbol="chevron.left" label="Back" onPress={() => {}} />
  </Toolbar.Leading>
  <Toolbar.Title subtitle="12 unread" part="title">
    Inbox
  </Toolbar.Title>
  <Toolbar.Trailing>
    <Toolbar.Group>
      <Toolbar.Action symbol="square.and.arrow.up" label="Share" onPress={() => {}} />
      <Toolbar.Action symbol="pencil" label="Edit" onPress={() => {}} disabled />
    </Toolbar.Group>
    <Toolbar.Action label="Done" prominent onPress={() => {}} haptic="none" />
  </Toolbar.Trailing>
</Toolbar.Root>;

<Toolbar.Root variant="clear" size="sm" bar>
  <Toolbar.Spacer />
</Toolbar.Root>;
<Toolbar.Root size="compact" title="Inbox" />;
<Toolbar.Root size="regular" />;

<GlassSurface variant="clear" radius="lg" padding="md" interactive>
  <Text>Now playing</Text>
</GlassSurface>;
<GlassSurface.Root
  variant="solid"
  styles={{ root: ({ tokens, state }) => ({ layout: { padding: tokens.spacing[state.padding] } }) }}
/>;

// @ts-expect-error Glass variants are explicit.
<Toolbar.Root variant="frosted" />;
// @ts-expect-error Sizes follow the kit scale and its named aliases.
<Toolbar.Root size="large" />;
// @ts-expect-error An action needs a spoken label.
<Toolbar.Action symbol="trash" onPress={() => {}} />;
// @ts-expect-error Custom parts must belong to this family.
<Toolbar.Title part="wrong">Inbox</Toolbar.Title>;
// @ts-expect-error Styles use the same named parts.
<Toolbar.Root styles={{ wrong: () => ({}) }} />;
// @ts-expect-error Radius uses theme tokens.
<GlassSurface radius={12} />;
// @ts-expect-error Toolbar parts do not apply to a standalone surface.
<GlassSurface styles={{ action: () => ({}) }} />;

function CustomPart() {
  useToolbarPart({ part: "trailing" }, "title");
  // @ts-expect-error Another family's part cannot attach.
  useToolbarPart({ part: "editor" }, "title");
}
