import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { BorderBeam, borderBeamPrimitive } from "nitro-blocks/border-beam";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "An assistant summarizing notes. A soft glow travels along the card's border while the work is in progress.",
    cardTitle: "Summarizing your notes",
    cardBody: "This takes a few seconds.",
    sizes: "Sizes",
    sizesBody: "A small beam around a search field and a large, slower one around a card.",
    search: "Ask anything",
    variants: "Variants",
    variantsBody: "Accent, neutral and spectrum tones.",
    accent: "Accent",
    neutral: "Neutral",
    spectrum: "Spectrum",
    controlled: "Controlled",
    controlledBody: "The screen owns `active`; the beam fades out and back in.",
    start: "Start",
    stop: "Stop",
    controller: "Controller",
    controllerBody: "The app reads and toggles the beam through its controller.",
    toggle: "Toggle with the controller",
    on: "Active",
    off: "Inactive",
    missing: "No controller",
  },
});

export default function BorderBeamDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [active, setActive] = useState(true);
  const [api] = useState(() => borderBeamPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const body = textStyle(tokens, "body");
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);
  const card = {
    layout: { padding: tokens.spacing.lg, gap: tokens.spacing.xs },
    style: { background: tokens.colors.surface, cornerRadius: tokens.radius.card, cornerCurve: "continuous" as const },
  };
  const chip = (label: string) => (
    <View
      layout={{ paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm }}
      style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.control }}
    >
      <Text {...textStyle(tokens, "subheadline")}>{label}</Text>
    </View>
  );

  return (
    <DemoPage>
      <DemoSection title={copy.example} description={copy.exampleBody}>
        <BorderBeam.Root size="md" label={copy.cardTitle}>
          <View {...card}>
            <Text {...textStyle(tokens, "headline")}>{copy.cardTitle}</Text>
            <Text {...muted}>{copy.cardBody}</Text>
          </View>
        </BorderBeam.Root>
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <DemoRow>
          <BorderBeam.Root size="sm" tone="accent" radius={tokens.radius.control}>
            {chip(copy.accent)}
          </BorderBeam.Root>
          <BorderBeam.Root size="sm" tone="neutral" radius={tokens.radius.control}>
            {chip(copy.neutral)}
          </BorderBeam.Root>
          <BorderBeam.Root size="sm" tone="spectrum" radius={tokens.radius.control}>
            {chip(copy.spectrum)}
          </BorderBeam.Root>
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizes} description={copy.sizesBody}>
        <BorderBeam.Root size="sm" radius={tokens.radius.full}>
          <View
            layout={{ height: 44, justifyContent: "center", paddingHorizontal: tokens.spacing.lg }}
            style={{ background: tokens.colors.fieldBackground, cornerRadius: tokens.radius.full }}
          >
            <Text {...textStyle(tokens, "body", tokens.colors.muted)}>{copy.search}</Text>
          </View>
        </BorderBeam.Root>
        <BorderBeam.Root size="lg" speed={0.7}>
          <View {...card}>
            <Text {...body}>{copy.cardTitle}</Text>
          </View>
        </BorderBeam.Root>
      </DemoSection>

      <DemoSection featured title={copy.controlled} description={copy.controlledBody}>
        <BorderBeam.Root active={active} tone="spectrum" size={launch.present ? "lg" : undefined}>
          <View
            {...card}
            layout={launch.present ? { ...card.layout, minHeight: 140, justifyContent: "center" } : card.layout}
          >
            <Text {...(launch.present ? textStyle(tokens, "title2") : body)}>
              {launch.present && active ? copy.cardTitle : active ? copy.on : copy.off}
            </Text>
          </View>
        </BorderBeam.Root>
        <DemoRow>
          <Button.Root label={copy.start} size="sm" variant="secondary" onPress={() => setActive(true)} />
          <Button.Root label={copy.stop} size="sm" variant="secondary" onPress={() => setActive(false)} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <BorderBeam.Root api={api} defaultActive={false}>
          <View {...card}>
            <Text {...body}>{copy.cardBody}</Text>
          </View>
        </BorderBeam.Root>
        <Button.Root
          label={copy.toggle}
          variant="primary"
          onPress={() => {
            const current = api.current;
            if (!current) return setReport(copy.missing);
            current.setActive(!current.getState().active);
            setReport(current.getState().active ? copy.on : copy.off);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
