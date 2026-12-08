import { VoiceGlow, voiceGlowPrimitive, useVoiceGlowPart } from "../../src/components/voice-glow";

const api = voiceGlowPrimitive.createApi();
<VoiceGlow.Root level={0.5} status="processing" reach={0.7} attack={0.05} release={0.4} radius={16} api={api} />;
<VoiceGlow.Root level={0.2} bands={[0.2, 0.4, 0.6, 0.8]} audioSource={{ mode: "manual" }}>{null}</VoiceGlow.Root>;
<VoiceGlow.Root audioSource={{ mode: "playback", source: "narration.m4a", playing: true, loop: true, channel: "main" }} />;

// @ts-expect-error Playback audio sources require a source string.
<VoiceGlow.Root audioSource={{ mode: "playback" }} />;
// @ts-expect-error Bands is a four-element tuple.
<VoiceGlow.Root bands={[0.2, 0.4]} />;

// @ts-expect-error The glow listens or processes; idle is the level at zero.
<VoiceGlow.Root status="idle" />;
// @ts-expect-error The level is a number the app passes in.
<VoiceGlow.Root level="loud" />;

function CustomPart() {
  useVoiceGlowPart({ part: "root" }, "root");
  // @ts-expect-error The glow has a single part.
  useVoiceGlowPart({ part: "glow" }, "root");
  return null;
}
void CustomPart;
