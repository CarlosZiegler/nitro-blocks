import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { LiquidMetal, liquidMetalPrimitive } from "nitro-blocks/liquid-metal";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "An upgrade button for a paywall, with slow chrome reflections, beveled refraction, and chromatic dispersion. Silver in light mode, obsidian chrome in dark.",
    upgrade: "Upgrade to Pro",
    variants: "Variants",
    variantsBody: "A liquid chrome ring around content on its own surface, alongside round and rounded-square fills.",
    plan: "Annual plan",
    tintTitle: "Tints",
    tintBody: "The metal in the theme accent and in gold.",
    tinted: "Accent tint",
    gold: "Gold tint",
    motionTitle: "Reduced motion",
    motionBody: "Holds the reflections still while keeping the sculpted metallic surface.",
    still: "Static chrome",
    controller: "Controller",
    controllerBody: "The app reads the example's variant and animation through its controller.",
    read: "Read state",
    readout: "{variant}, animated: {animated}",
    missing: "No controller",
  },
});

export default function LiquidMetalDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [api] = useState(() => liquidMetalPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);
  const centered = { height: 52, alignItems: "center", justifyContent: "center" } as const;

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <LiquidMetal.Root radius={tokens.radius.full} api={api} layout={launch.present ? { ...centered, height: 80 } : centered}>
          <Text {...textStyle(tokens, launch.present ? "title2" : "headline")}>{copy.upgrade}</Text>
        </LiquidMetal.Root>
        {launch.present ? (
          <DemoRow>
            <LiquidMetal.Root radius={64} layout={{ width: 128, height: 128 }} />
            <LiquidMetal.Root tint="#D9A441" radius={36} layout={{ width: 128, height: 128 }} />
          </DemoRow>
        ) : null}
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <DemoRow>
          <LiquidMetal.Root radius={48} layout={{ width: 96, height: 96 }} />
          <LiquidMetal.Root radius={24} layout={{ width: 96, height: 96 }} />
          <LiquidMetal.Root tint="#D9A441" radius={48} layout={{ width: 96, height: 96 }} />
        </DemoRow>
        <LiquidMetal.Root variant="border" borderWidth={3} radius={tokens.radius.card}>
          <View
            layout={{ padding: tokens.spacing.lg, margin: 3 }}
            style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card - 3 }}
          >
            <Text {...textStyle(tokens, "headline")}>{copy.plan}</Text>
          </View>
        </LiquidMetal.Root>
      </DemoSection>

      <DemoSection title={copy.tintTitle} description={copy.tintBody}>
        <LiquidMetal.Root tint={tokens.colors.accent} radius={tokens.radius.control} layout={centered}>
          <Text {...textStyle(tokens, "headline")}>{copy.tinted}</Text>
        </LiquidMetal.Root>
        <LiquidMetal.Root tint="#D9A441" radius={tokens.radius.control} layout={centered}>
          <Text {...textStyle(tokens, "headline")}>{copy.gold}</Text>
        </LiquidMetal.Root>
      </DemoSection>

      <DemoSection title={copy.motionTitle} description={copy.motionBody}>
        <LiquidMetal.Root reducedMotion radius={tokens.radius.full} layout={centered}>
          <Text {...textStyle(tokens, "headline")}>{copy.still}</Text>
        </LiquidMetal.Root>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? format(copy.readout, { variant: state.variant, animated: String(state.animated) }) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
