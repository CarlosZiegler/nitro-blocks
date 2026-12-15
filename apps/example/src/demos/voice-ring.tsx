import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { VoiceRing, voiceRingPrimitive, type VoiceRingStatus } from "nitro-blocks/voice-ring";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";
import { useDemoVoice } from "./effects/use-demo-voice";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "In a voice conversation, the inner, middle, and outer loops follow the lows, mids, and highs the app reports, generated here. A highlight runs while the reply forms.",
    voice: "Voice conversation",
    working: "Thinking",
    idle: "Idle",
    listening: "Simulated",
    processing: "Processing",
    sizes: "Sizes",
    controller: "Controller",
    controllerBody: "The app reads the example's status through its controller.",
    read: "Read state",
    readout: "{status}, busy: {busy}",
    missing: "No controller",
  },
});

export default function VoiceRingDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [status, setStatus] = useState<VoiceRingStatus>(launch.present ? "idle" : "listening");
  const { level, bands } = useDemoVoice(status === "listening");
  const [api] = useState(() => voiceRingPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <DemoRow>
          <VoiceRing.Root
            label={copy.voice}
            busyLabel={copy.working}
            status={status}
            level={level}
            bands={bands}
            size="lg"
            layout={launch.present ? { width: 276, height: 276 } : undefined}
            api={api}
          />
        </DemoRow>
        <DemoRow>
          <Button.Root
            label={copy.idle}
            size="sm"
            variant="secondary"
            onPress={() => setStatus("idle")}
          />
          <Button.Root
            label={copy.listening}
            size="sm"
            variant="secondary"
            onPress={() => setStatus("listening")}
          />
          <Button.Root
            label={copy.processing}
            size="sm"
            variant="secondary"
            onPress={() => setStatus("processing")}
          />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.sizes}>
        <DemoRow>
          <VoiceRing.Root label={copy.voice} status="listening" level={level} bands={bands} size="sm" />
          <VoiceRing.Root label={copy.voice} status="processing" size="md" />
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
