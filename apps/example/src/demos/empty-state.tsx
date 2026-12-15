import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { EmptyState, emptyStatePrimitive, type EmptyStateSize } from "nitro-blocks/empty-state";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "An albums screen before the first album, with Add and Import. Add an album, then remove it.",
    title: "No albums yet",
    body: "Albums you add on this device show up here.",
    add: "Add album",
    album: "Untitled album",
    remove: "Remove album",
    import: "Import",
    sizesTitle: "Sizes",
    sizesBody: "Compact fits a panel or an inbox. The Example above is regular.",
    compactHeading: "No messages",
    compactBody: "New messages land in this inbox.",
    compose: "Compose",
    controllerTitle: "Controller",
    regular: "Regular",
    compact: "Compact",
    read: "Read state",
    missing: "No controller",
  },
});

export default function EmptyStateDemo() {
  const copy = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [hasAlbum, setHasAlbum] = useState(false);
  const [size, setSize] = useState<EmptyStateSize>("regular");
  const [api] = useState(() => emptyStatePrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        {hasAlbum ? (
          <>
            <Text {...textStyle(tokens, "title3")}>{copy.album}</Text>
            <Button.Root
              label={copy.remove}
              variant="secondary"
              onPress={() => setHasAlbum(false)}
            />
          </>
        ) : (
          <EmptyState.Root
            title={copy.title}
            description={copy.body}
            symbol="square.stack"
            size="regular"
            primary={<Button.Root label={copy.add} onPress={() => setHasAlbum(true)} />}
            secondary={
              <Button.Root label={copy.import} variant="secondary" onPress={echo(copy.import)} />
            }
          />
        )}
      </DemoSection>

      <DemoSection title={copy.sizesTitle} description={copy.sizesBody}>
        <EmptyState.Root
          title={copy.compactHeading}
          description={copy.compactBody}
          symbol="tray"
          size="compact"
          primary={<Button.Root label={copy.compose} size="sm" onPress={echo(copy.compose)} />}
        />
      </DemoSection>

      <DemoSection title={copy.controllerTitle}>
        <EmptyState.Root
          title={copy.title}
          description={copy.body}
          symbol="square.stack"
          size={size}
          api={api}
          primary={<Button.Root label={copy.add} size="sm" onPress={echo(copy.add)} />}
        />
        <DemoRow>
          <Button.Root
            label={copy.regular}
            size="sm"
            variant="secondary"
            onPress={() => setSize("regular")}
          />
          <Button.Root
            label={copy.compact}
            size="sm"
            variant="secondary"
            onPress={() => setSize("compact")}
          />
        </DemoRow>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(
              state ? (state.size === "compact" ? copy.compact : copy.regular) : copy.missing,
            );
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
