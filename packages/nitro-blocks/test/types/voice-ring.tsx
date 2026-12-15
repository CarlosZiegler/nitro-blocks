import { VoiceRing, voiceRingPrimitive, useVoiceRingPart } from "../../src/components/voice-ring";

const api = voiceRingPrimitive.createApi();
<VoiceRing.Root label="Voice" busyLabel="Thinking" status="processing" level={0.3} size="lg" api={api} />;
<VoiceRing.Root
  label="Voice"
  status="listening"
  bands={[0.1, 0.3, 0.5, 0.7]}
  audioSource={{ mode: "playback", source: "narration.m4a", playing: true }}
/>;

// @ts-expect-error A label is required.
<VoiceRing.Root status="idle" />;
// @ts-expect-error Status is idle, listening or processing.
<VoiceRing.Root label="Voice" status="speaking" />;

function CustomPart() {
  useVoiceRingPart({ part: "ring" }, "root");
  return null;
}
void CustomPart;
