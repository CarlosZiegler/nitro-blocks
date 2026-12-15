import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { CloseButton, closeButtonPrimitive } from "nitro-blocks/close-button";
import type { IconButtonSize } from "nitro-blocks/icon-button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { usePressEcho } from "../shell/PressEcho";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    glass: "Liquid Glass",
    glassHint: "Over media, the iOS 26 close button is a glass circle with an xmark. Glass off draws a solid circle. The second row is disabled and busy.",
    close: "Close",
    dismissPhoto: "Close photo",
    photosClosed: "{count} of 3 photos closed",
    restorePhotos: "Show photos again",
    example: "Example",
    exampleHint: "A trial banner: the plain close button dismisses it, as it does on cards and grouped content.",
    banner: "Your trial ends in 3 days.",
    dismissBanner: "Dismiss banner",
    dismissed: "Banner dismissed. Showing it again.",
    sizes: "Sizes",
    states: "States",
    closing: "Closing",
    controller: "Controller",
    controllerHint: "The agent and the app close through the same controller.",
    closeFromApp: "Close from the app",
    closes: "Closed {count} times",
  },
});

const sizes: IconButtonSize[] = ["sm", "md", "lg"];

export default function CloseButtonDemo() {
  const t = useStrings(strings);
  const echo = usePressEcho();
  const { tokens } = useTheme();
  const [bannerVisible, setBannerVisible] = useState(true);
  // Each glass close button closes its own photo, so the press has a visible result.
  const [photos, setPhotos] = useState<readonly IconButtonSize[]>(sizes);
  const [closes, setCloses] = useState(0);
  const [api] = useState(closeButtonPrimitive.createApi);
  const body = textStyle(tokens, "subheadline", tokens.colors.foreground);
  const readout = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleHint}>
        <View
          layout={{
            flexDirection: "row",
            alignItems: "center",
            gap: tokens.spacing.md,
            padding: tokens.spacing.lg,
          }}
          style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card, cornerCurve: "continuous" }}
        >
          <Text {...body} layout={{ flex: 1 }}>
            {bannerVisible ? t.banner : t.dismissed}
          </Text>
          <CloseButton.Root
            label={t.dismissBanner}
            variant="plain"
            size="sm"
            onPress={() => setBannerVisible((visible) => !visible)}
          />
        </View>
      </DemoSection>

      <DemoSection title={t.sizes}>
        <DemoRow>
          {sizes.map((size) => (
            <CloseButton.Root key={size} label={t.close} variant="plain" size={size} onPress={echo(t.close)} />
          ))}
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.states}>
        <DemoRow>
          <CloseButton.Root label={t.close} variant="plain" disabled onPress={echo(t.close)} />
          <CloseButton.Root label={t.close} variant="plain" busy busyLabel={t.closing} onPress={echo(t.close)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.glass} description={t.glassHint} backdrop>
        <View
          layout={{
            flexDirection: "row",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: tokens.spacing.sm,
            minHeight: 52,
          }}
        >
          {photos.length < sizes.length ? (
            <Button.Root
              label={t.restorePhotos}
              variant="secondary"
              size="sm"
              layout={{ marginRight: "auto" }}
              onPress={() => setPhotos(sizes)}
            />
          ) : null}
          {photos.map((size) => (
            <CloseButton.Root
              key={size}
              label={t.dismissPhoto}
              size={size}
              onPress={() => setPhotos((open) => open.filter((photo) => photo !== size))}
            />
          ))}
        </View>
        {photos.length < sizes.length ? (
          <Text {...readout}>{format(t.photosClosed, { count: sizes.length - photos.length })}</Text>
        ) : null}
        <View layout={{ flexDirection: "row", justifyContent: "flex-end", gap: tokens.spacing.sm }}>
          <CloseButton.Root label={t.dismissPhoto} disabled onPress={echo(t.dismissPhoto)} />
          <CloseButton.Root label={t.dismissPhoto} busy busyLabel={t.closing} onPress={echo(t.dismissPhoto)} />
        </View>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerHint}>
        <DemoRow>
          <CloseButton.Root
            label={t.close}
            variant="plain"
            agentId="close"
            api={api}
            onPress={() => setCloses((count) => count + 1)}
          />
          <Button.Root label={t.closeFromApp} variant="outline" size="sm" onPress={() => void api.current?.press("api")} />
        </DemoRow>
        <Text {...readout}>{format(t.closes, { count: closes })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
