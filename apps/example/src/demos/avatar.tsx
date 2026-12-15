import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Avatar, avatarPrimitive, type AvatarImageStatus } from "nitro-blocks/avatar";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "A project's members: initials take a color from the name, and extra people collapse into one count.",
    amara: "Amara Linden",
    gemma: "Gemma Holt",
    arlo: "Arlo Thorne",
    kira: "Kira Jensen",
    mara: "Mara Hale",
    sizesTitle: "Sizes",
    variantsTitle: "Variants",
    variantsBody: "Circle is the default; rounded draws a rounded square.",
    compositionTitle: "Composition",
    compositionBody: "A group stacks avatars and collapses extra people into one count.",
    more: "{count} more",
    controlledTitle: "Controlled",
    controlledBody: "The screen owns the image status.",
    loading: "Loading",
    error: "Error",
    idle: "Idle",
    controllerTitle: "Controller",
    controllerBody: "The app reads the avatar's initials and image status through its controller.",
    read: "Read state",
    stateReadout: "{initials} · {status}",
    missing: "No controller",
  },
});

export default function AvatarDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [status, setStatus] = useState<AvatarImageStatus>("idle");
  const [api] = useState(() => avatarPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        <DemoRow>
          <Avatar.Root name={copy.amara} size="xl" />
          <Avatar.Root name={copy.gemma} size="lg" />
          <Avatar.Root name={copy.arlo} size="md" />
          <Avatar.Root name={copy.kira} size="sm" />
        </DemoRow>
        <Avatar.Group max={3} size="lg" overflowLabel={(count) => format(copy.more, { count })}>
          <Avatar.Root name={copy.amara} />
          <Avatar.Root name={copy.gemma} />
          <Avatar.Root name={copy.arlo} />
          <Avatar.Root name={copy.kira} />
          <Avatar.Root name={copy.mara} />
        </Avatar.Group>
      </DemoSection>

      <DemoSection title={copy.variantsTitle} description={copy.variantsBody}>
        <DemoRow>
          <Avatar.Root name={copy.amara} size="lg" variant="rounded" />
          <Avatar.Root name={copy.gemma} size="md" variant="rounded" />
          <Avatar.Root name={copy.arlo} size="sm" variant="rounded" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizesTitle}>
        <DemoRow>
          <Avatar.Root name={copy.amara} size="sm" />
          <Avatar.Root name={copy.gemma} size="md" />
          <Avatar.Root name={copy.arlo} size="lg" />
          <Avatar.Root name={copy.kira} size="xl" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.compositionTitle} description={copy.compositionBody}>
        <Avatar.Group max={4} size="md" overflowLabel={(count) => format(copy.more, { count })}>
          <Avatar.Root name={copy.amara} />
          <Avatar.Root name={copy.gemma} />
          <Avatar.Root name={copy.arlo} />
          <Avatar.Root name={copy.kira} />
          <Avatar.Root name={copy.mara} />
        </Avatar.Group>
      </DemoSection>

      <DemoSection title={copy.controlledTitle} description={copy.controlledBody}>
        <Avatar.Root
          name={copy.amara}
          size="xl"
          status={status}
          onStatusChange={(next) => setStatus(next)}
          api={api}
        />
        <Text {...muted}>{status}</Text>
        <DemoRow>
          <Button.Root label={copy.idle} size="sm" variant="secondary" onPress={() => setStatus("idle")} />
          <Button.Root label={copy.loading} size="sm" variant="secondary" onPress={() => setStatus("loading")} />
          <Button.Root label={copy.error} size="sm" variant="secondary" onPress={() => setStatus("error")} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controllerTitle} description={copy.controllerBody}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(
              state ? format(copy.stateReadout, { initials: state.initials, status: state.status }) : copy.missing,
            );
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
