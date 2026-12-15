import {
  EmptyState,
  emptyStatePrimitive,
  useEmptyStatePart,
  type EmptyStateProps,
} from "../../src/components/empty-state";

const api = emptyStatePrimitive.createApi();

const customStyles = {
  title: ({ tokens, size }) => ({
    text: { color: tokens.colors.foreground, fontSize: size === "compact" ? 17 : 20 },
  }),
  icon: ({ tokens }) => ({ style: { background: tokens.colors.accentSoft } }),
} satisfies EmptyStateProps["styles"];

<EmptyState.Root
  title="No messages"
  description="New mail shows up here."
  symbol="tray"
  size="regular"
  api={api}
  styles={customStyles}
>
  <EmptyState.Icon />
  <EmptyState.Title />
  <EmptyState.Description />
  <EmptyState.Actions>
    <EmptyState.Primary />
    <EmptyState.Secondary />
  </EmptyState.Actions>
</EmptyState.Root>;

// @ts-expect-error EmptyState sizes are compact and regular.
<EmptyState.Root title="No messages" size="lg" />;

// @ts-expect-error Styles keys must be valid EmptyState parts.
<EmptyState.Root title="No messages" styles={{ wrong: () => ({}) }} />;

function CustomPart() {
  useEmptyStatePart({ part: "title" }, "title");
  // @ts-expect-error Another family's part cannot attach to EmptyState.
  useEmptyStatePart({ part: "editor" }, "title");
}
