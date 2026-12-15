import { useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { ThinkingOrb, thinkingOrbPrimitive, type ThinkingOrbStatus } from "nitro-blocks/thinking-orb";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { useDemoVoice } from "./effects/use-demo-voice";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "Next to an assistant's pending reply, in place of a spinner while it works on the answer.",
    assistant: "Assistant",
    thinking: "Thinking",
    states: "States",
    statesBody: "Compare thinking and idle, then make the orb speak with a generated level and lows, mids, and highs.",
    idle: "Idle",
    speaking: "Simulated",
    sizes: "Sizes",
    variants: "Variants",
    variantsBody: "Accent, neutral and spectrum tones.",
    pending: "Looking through your calendar…",
    controller: "Controller",
    controllerBody: "The app reads the status of the switchable orb through its controller.",
    read: "Read state",
    readout: "{status}, busy: {busy}",
    missing: "No controller",
  },
});

export default function ThinkingOrbDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [status, setStatus] = useState<ThinkingOrbStatus>(launch.section === "speaking" ? "speaking" : "thinking");
  const { level, bands } = useDemoVoice(status === "speaking");
  const [api] = useState(() => thinkingOrbPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection title={copy.example} description={copy.exampleBody}>
        <View
          layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm, padding: tokens.spacing.md }}
          style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card }}
        >
          <ThinkingOrb.Root label={copy.assistant} busyLabel={copy.thinking} status="thinking" size="sm" />
          <Text {...textStyle(tokens, "body", tokens.colors.muted)}>{copy.pending}</Text>
        </View>
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <DemoRow>
          <ThinkingOrb.Root label={copy.assistant} status="thinking" tone="accent" />
          <ThinkingOrb.Root label={copy.assistant} status="thinking" tone="neutral" />
          <ThinkingOrb.Root label={copy.assistant} status="thinking" tone="spectrum" />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizes}>
        <DemoRow>
          <ThinkingOrb.Root label={copy.assistant} status="thinking" size="sm" />
          <ThinkingOrb.Root label={copy.assistant} status="thinking" size="md" />
          <ThinkingOrb.Root label={copy.assistant} status="thinking" size="lg" />
        </DemoRow>
      </DemoSection>

      <DemoSection featured title={copy.states} description={copy.statesBody}>
        {launch.present ? null : (
          <DemoRow>
            <ThinkingOrb.Root label={copy.assistant} busyLabel={copy.thinking} status="thinking" size="lg" />
            <ThinkingOrb.Root label={copy.assistant} status="idle" size="lg" />
          </DemoRow>
        )}
        <ThinkingOrb.Root
          label={copy.assistant}
          busyLabel={copy.thinking}
          status={status}
          level={level}
          bands={bands}
          size="lg"
          api={api}
          tone={launch.present ? "spectrum" : undefined}
          layout={launch.present ? { width: 256, height: 256, alignSelf: "center" } : { width: 96, height: 96 }}
        />
        <DemoRow>
          <Button.Root
            label={copy.idle}
            size="sm"
            variant="secondary"
            onPress={() => setStatus("idle")}
          />
          <Button.Root
            label={copy.thinking}
            size="sm"
            variant="secondary"
            onPress={() => setStatus("thinking")}
          />
          <Button.Root
            label={copy.speaking}
            size="sm"
            variant="secondary"
            onPress={() => setStatus("speaking")}
          />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? format(copy.readout, { status: state.status, busy: String(state.busy) }) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
