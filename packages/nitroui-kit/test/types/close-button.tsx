import { CloseButton, closeButtonPrimitive, useCloseButtonPart, type CloseButtonProps } from "../../src/components/close-button";

const styles = {
  icon: ({ tokens, variant }) => ({
    text: { color: variant === "plain" ? tokens.colors.muted : tokens.colors.foreground },
  }),
} satisfies CloseButtonProps["styles"];

<CloseButton.Root label="Close" onPress={() => {}} />;
<CloseButton.Root label="Close" variant="plain" size="sm" styles={styles} onPress={() => {}} />;
<CloseButton.Root label="Dismiss" variant="glass" size="lg" busy busyLabel="Closing" onPress={async () => {}} />;
<CloseButton.Root label="Close" onPress={() => {}}>
  <CloseButton.Icon />
  <CloseButton.BusyIndicator />
</CloseButton.Root>;
<CloseButton.Root label="Close" onPress={() => {}}>
  <CloseButton.Icon part="icon">xmark.circle.fill</CloseButton.Icon>
</CloseButton.Root>;

// @ts-expect-error The close button needs a localized spoken name.
<CloseButton.Root onPress={() => {}} />;
// @ts-expect-error Close buttons are glass or plain.
<CloseButton.Root label="Close" variant="danger" onPress={() => {}} />;
// @ts-expect-error The glyph is always xmark.
<CloseButton.Root label="Close" icon="trash" onPress={() => {}} />;
// @ts-expect-error Styles use IconButton's part names.
<CloseButton.Root label="Close" onPress={() => {}} styles={{ label: () => ({}) }} />;

const api = closeButtonPrimitive.createApi();
api.current?.press("agent");
// @ts-expect-error The controller takes an action source.
api.current?.press("touch");

// @ts-expect-error Close buttons have sizes sm, md and lg.
<CloseButton.Root label="Close" size="xl" onPress={() => {}} />;

function CustomPart() {
  useCloseButtonPart({ part: "icon" }, "icon");
  // @ts-expect-error Another family's part cannot attach.
  useCloseButtonPart({ part: "label" }, "icon");
}
