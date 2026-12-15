import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Avatar } from "nitro-blocks/avatar";
import { Badge, badgePrimitive } from "nitro-blocks/badge";
import { Button } from "nitro-blocks/button";
import { Icon } from "nitro-blocks/icon";
import { IconButton } from "nitro-blocks/icon-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    exampleTitle: "Example",
    exampleBody: "A New tag and unread counts, alone and on a profile picture and a bell. Tap the bell to read them.",
    fresh: "New",
    inbox: "Notifications",
    clear: "Read notifications",
    profile: "Amara Linden",
    variantsTitle: "Variants",
    variantsBody: "Solid, soft and outline styles.",
    soft: "Soft",
    outline: "Outline",
    solid: "Solid",
    sizesTitle: "Sizes",
    sizesBody: "Small, medium and large counts, and a dot for presence.",
    online: "Online",
    cappedTitle: "Capped count",
    cappedBody: "The screen shows 99+. VoiceOver reads the full count.",
    compositionTitle: "Composition",
    compositionBody: "A badge pinned to any corner of an icon button or an avatar.",
    messages: "Messages",
    alerts: "Alerts",
    gemma: "Gemma Holt",
    controllerTitle: "Controller",
    read: "Read state",
    stateReadout: "{spoken} · shown {shown}",
    missing: "No controller",
  },
});

export default function BadgeDemo() {
  const copy = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [unread, setUnread] = useState(true);
  const [api] = useState(() => badgePrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.exampleTitle} description={copy.exampleBody}>
        <DemoRow>
          <Badge.Root label={copy.fresh} intent="accent" variant="solid" />
          <Badge.Root count={3} intent="danger" variant="solid" />
          <Badge.Root count={8} intent="success" variant="soft" />
          <Badge.Root count={2} intent="warning" variant="outline" />
        </DemoRow>
        <DemoRow>
          <Badge.Anchor>
            <Avatar.Root name={copy.profile} size="lg" />
            <Badge.Root count={3} intent="danger" variant="solid" size="sm" />
          </Badge.Anchor>
          <Badge.Anchor>
            <IconButton.Root
              label={copy.clear}
              variant="tertiary"
              onPress={() => setUnread((value) => !value)}
              icon={<Icon symbol="bell" />}
            />
            {unread && <Badge.Root count={3} intent="danger" accessibilityLabel={copy.alerts} />}
          </Badge.Anchor>
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.variantsTitle} description={copy.variantsBody}>
        <DemoRow>
          <Badge.Root label={copy.solid} intent="accent" variant="solid" />
          <Badge.Root label={copy.soft} intent="accent" variant="soft" />
          <Badge.Root label={copy.outline} intent="accent" variant="outline" />
          <Badge.Root label={copy.fresh} intent="default" variant="soft" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizesTitle} description={copy.sizesBody}>
        <DemoRow>
          <Badge.Root count={4} size="sm" intent="accent" />
          <Badge.Root count={4} size="md" intent="accent" />
          <Badge.Root count={4} size="lg" intent="accent" />
          <Badge.Root dot intent="success" accessibilityLabel={copy.online} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.compositionTitle} description={copy.compositionBody}>
        <DemoRow>
          <Badge.Anchor placement="top-start">
            <IconButton.Root
              label={copy.messages}
              variant="ghost"
              onPress={echo(copy.messages)}
              icon={<Icon symbol="message" />}
            />
            <Badge.Root count={12} intent="accent" size="sm" />
          </Badge.Anchor>
          <Badge.Anchor placement="bottom-end">
            <Avatar.Root name={copy.gemma} size="lg" variant="rounded" />
            <Badge.Root dot intent="success" accessibilityLabel={copy.online} />
          </Badge.Anchor>
          <Badge.Anchor placement="bottom-start">
            <Avatar.Root name={copy.profile} size="lg" />
            <Badge.Root count={5} intent="warning" variant="solid" size="sm" />
          </Badge.Anchor>
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.cappedTitle} description={copy.cappedBody}>
        <Badge.Root count={120} intent="danger" variant="solid" api={api} />
      </DemoSection>

      <DemoSection title={copy.controllerTitle}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(
              state
                ? format(copy.stateReadout, {
                    spoken: state.spokenLabel,
                    shown: state.displayLabel,
                  })
                : copy.missing,
            );
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
