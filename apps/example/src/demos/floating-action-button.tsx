import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  FloatingActionButton,
  floatingActionButtonPrimitive,
  type FloatingActionButtonSize,
  type FloatingActionButtonVariant,
} from "nitro-blocks/floating-action-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "A library screen: accent-tinted glass floats above the content, placed in the corner to write a new message.",
    library: "Library",
    compose: "New message",
    variants: "Variants",
    variantsHint: "glass-prominent is the default. Glass off draws a solid accent circle with a shadow.",
    add: "Add",
    scan: "Scan",
    record: "Record",
    edit: "Edit",
    composition: "Composition",
    compositionHint: "Extended: the label shows beside the glyph.",
    newNote: "New note",
    sizes: "Sizes",
    states: "States",
    upload: "Upload",
    uploading: "Uploading",
    uploads: "Uploaded {count} times",
    unavailable: "Unavailable",
    controller: "Controller",
    controllerHint: "The agent and the app press the floating action through its controller.",
    pressFromApp: "Press from the app",
    created: "Created {count} notes",
  },
});

const variants: { variant: FloatingActionButtonVariant; icon: string; key: "add" | "scan" | "record" | "edit" }[] = [
  { variant: "glass-prominent", icon: "plus", key: "add" },
  { variant: "glass", icon: "qrcode.viewfinder", key: "scan" },
  { variant: "primary", icon: "mic.fill", key: "record" },
  { variant: "secondary", icon: "pencil", key: "edit" },
];
const sizes: FloatingActionButtonSize[] = ["sm", "md", "lg"];

export default function FloatingActionButtonDemo() {
  const t = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [uploads, setUploads] = useState(0);
  const [notes, setNotes] = useState(0);
  const [api] = useState(floatingActionButtonPrimitive.createApi);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint} backdrop>
        <View layout={{ height: 168 }}>
          <Text {...textStyle(tokens, "title2")}>{t.library}</Text>
          <FloatingActionButton.Root
            label={t.compose}
            icon="square.and.pencil"
            layout={{ position: "absolute", right: 0, bottom: 0 }}
            onPress={echo(t.compose)}
          />
        </View>
      </DemoSection>

      <DemoSection title={t.variants} description={t.variantsHint} backdrop>
        <DemoRow>
          {variants.map(({ variant, icon, key }) => (
            <FloatingActionButton.Root key={variant} label={t[key]} icon={icon} variant={variant} onPress={echo(t[key])} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.sizes}>
        <DemoRow>
          {sizes.map((size) => (
            <FloatingActionButton.Root key={size} label={t.add} icon="plus" size={size} variant="primary" onPress={echo(t.add)} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.composition} description={t.compositionHint}>
        <DemoRow>
          <FloatingActionButton.Root label={t.newNote} icon="plus" extended variant="primary" onPress={echo(t.newNote)} />
          <FloatingActionButton.Root label={t.scan} icon="qrcode.viewfinder" extended variant="secondary" size="sm" onPress={echo(t.scan)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.states}>
        <DemoRow>
          <FloatingActionButton.Root
            label={t.upload}
            busyLabel={t.uploading}
            icon="icloud.and.arrow.up"
            variant="primary"
            onPress={async () => {
              await new Promise<void>((resolve) => setTimeout(resolve, 2000));
              setUploads((count) => count + 1);
            }}
          />
          <FloatingActionButton.Root label={t.unavailable} icon="plus" variant="primary" disabled onPress={echo(t.unavailable)} />
        </DemoRow>
        <Text {...readout}>{format(t.uploads, { count: uploads })}</Text>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <DemoRow>
          <FloatingActionButton.Root
            label={t.newNote}
            icon="plus"
            variant="primary"
            size="sm"
            agentId="new-note"
            api={api}
            onPress={() => setNotes((count) => count + 1)}
          />
          <Button.Root label={t.pressFromApp} variant="outline" size="sm" onPress={() => void api.current?.press("api")} />
        </DemoRow>
        <Text {...readout}>{format(t.created, { count: notes })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
