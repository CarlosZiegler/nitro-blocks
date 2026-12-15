import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Badge } from "nitro-blocks/badge";
import { Button } from "nitro-blocks/button";
import { LinkButton, linkButtonPrimitive, type LinkButtonSize } from "nitro-blocks/link-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleHint: "A sign-in footer: Terms and Privacy open in the browser, Forgot password? runs an action.",
    agreePrefix: "By continuing you agree to the",
    terms: "Terms of Service",
    and: "and",
    privacy: "Privacy Policy",
    forgot: "Forgot password?",
    resetSent: "Reset link sent {count} times",
    docs: "Read the docs",
    sizes: "Sizes",
    small: "Small link",
    medium: "Medium link",
    large: "Large link",
    states: "States",
    unavailable: "Unavailable link",
    broken: "Broken destination",
    openFailed: "No app could open the link.",
    controller: "Controller",
    controllerHint: "The agent and the app press links through the same controller.",
    showMore: "Show more",
    pressFromApp: "Press from the app",
    presses: "Pressed {count} times",
  },
});

const sizes: { size: LinkButtonSize; key: "small" | "medium" | "large" }[] = [
  { size: "sm", key: "small" },
  { size: "md", key: "medium" },
  { size: "lg", key: "large" },
];

export default function LinkButtonDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [resets, setResets] = useState(0);
  const [failure, setFailure] = useState(false);
  const [presses, setPresses] = useState(0);
  const [api] = useState(linkButtonPrimitive.createApi);
  const body = textStyle(tokens, "subheadline", tokens.colors.muted);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <View layout={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: tokens.spacing.xs }}>
          <Text {...body}>{t.agreePrefix}</Text>
          <LinkButton.Root label={t.terms} size="sm" href="https://example.com/terms" external={false} />
          <Text {...body}>{t.and}</Text>
          <LinkButton.Root label={t.privacy} size="sm" href="https://example.com/privacy" external={false} />
        </View>
        <DemoRow>
          <LinkButton.Root label={t.forgot} onPress={() => setResets((count) => count + 1)} />
          <LinkButton.Root label={t.docs} href="https://example.com/docs" />
        </DemoRow>
        {resets > 0 && <Badge.Root label={format(t.resetSent, { count: resets })} intent="success" />}
      </DemoSection>

      <DemoSection title={t.sizes}>
        <View layout={{ gap: tokens.spacing.sm, alignItems: "flex-start" }}>
          {sizes.map(({ size, key }) => (
            <LinkButton.Root key={size} label={t[key]} size={size} href="https://example.com" />
          ))}
        </View>
      </DemoSection>

      <DemoSection title={t.states}>
        <DemoRow>
          <LinkButton.Root label={t.unavailable} href="https://example.com" disabled />
          <LinkButton.Root
            label={t.broken}
            href="nitroui-example-missing://open"
            onOpenError={() => setFailure(true)}
          />
        </DemoRow>
        {failure ? <Text {...readout}>{t.openFailed}</Text> : null}
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <DemoRow>
          <LinkButton.Root label={t.showMore} agentId="show-more" api={api} onPress={() => setPresses((count) => count + 1)} />
          <Button.Root label={t.pressFromApp} variant="outline" size="sm" onPress={() => void api.current?.press("api")} />
        </DemoRow>
        <Text {...readout}>{format(t.presses, { count: presses })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
