import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import {
  VoiceGlow,
  voiceGlowPrimitive,
  type VoiceGlowStatus,
} from "nitro-blocks/voice-glow";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { useDemoVoice } from "./effects/use-demo-voice";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "In a voice prompt, the glow follows the level and the low, mid, and high frequencies the app reports. This example generates them; the kit never opens the microphone.",
    prompt: "Listening…",
    listen: "Simulated",
    silent: "Silence",
    process: "Process",
    edgeTitle: "Screen edge",
    edgeBody: "Under the bottom of a full-screen voice mode.",
    variants: "Variants",
    variantsBody: "Accent and neutral tones.",
    controller: "Controller",
    controllerBody: "The app reads the example's status through its controller.",
    read: "Read state",
    readout: "{status}, animated: {animated}",
    missing: "No controller",
  },
});

export default function VoiceGlowDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [speaking, setSpeaking] = useState(true);
  const [status, setStatus] = useState<VoiceGlowStatus>("listening");
  const { level, bands } = useDemoVoice(speaking && status === "listening");
  const [api] = useState(() => voiceGlowPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <VoiceGlow.Root
          level={level}
          bands={bands}
          status={status}
          reach={launch.present ? 0.94 : undefined}
          radius={tokens.radius.card}
          api={api}
          layout={{ height: launch.present ? 230 : 140, justifyContent: "flex-end", padding: tokens.spacing.md }}
        >
          <View
            layout={{ height: 48, justifyContent: "center", paddingHorizontal: tokens.spacing.lg }}
            style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.full }}
          >
            <Text {...textStyle(tokens, "body", tokens.colors.muted)}>
              {copy.prompt}
            </Text>
          </View>
        </VoiceGlow.Root>
        <DemoRow>
          <Button.Root
            label={copy.listen}
            size="sm"
            variant="secondary"
            onPress={() => {
              setSpeaking(true);
              setStatus("listening");
            }}
          />
          <Button.Root
            label={copy.silent}
            size="sm"
            variant="secondary"
            onPress={() => setSpeaking(false)}
          />
          <Button.Root label={copy.process} size="sm" variant="secondary" onPress={() => setStatus("processing")} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <VoiceGlow.Root level={level} bands={bands} tone="accent" radius={tokens.radius.card} layout={{ height: 80 }} />
        <VoiceGlow.Root level={level} bands={bands} tone="neutral" radius={tokens.radius.card} layout={{ height: 80 }} />
      </DemoSection>

      <DemoSection title={copy.edgeTitle} description={copy.edgeBody}>
        <View layout={{ height: 220 }} style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card }}>
          <VoiceGlow.Root
            level={level}
            bands={bands}
            reach={0.85}
            radius={tokens.radius.card}
            layout={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 160 }}
          />
        </View>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? format(copy.readout, { status: state.status, animated: String(state.animated) }) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
