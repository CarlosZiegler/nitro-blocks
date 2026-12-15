import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { ThemeProvider } from "nitro-blocks/theme";
import { VoiceGlow } from "nitro-blocks/voice-glow";
import { reportGpu, sampleEffect, waitForFrames } from "./effects-support";

function glow(level: number, reducedMotion = false) {
  return (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <VoiceGlow.Root level={level} release={0.2} layout={{ width: 320, height: 140 }}>
        <Text>Listening</Text>
      </VoiceGlow.Root>
    </ThemeProvider>
  );
}

it("rises with the level and falls back with its release, natively", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(glow(0));
  await mounted.rerender(glow(1));
  await waitFor(() => expect(sampleEffect("voiceGlow")?.level).toBeCloseTo(1, 2));
  reportGpu("voiceGlow", await waitForFrames("voiceGlow", 30));

  await mounted.rerender(glow(0));
  await waitFor(() => expect(sampleEffect("voiceGlow")?.level).toBeCloseTo(0, 2));
  await mounted.unmount();
});

it("still follows the voice under reduced motion, then lets the display link rest", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(glow(0, true));
  await mounted.rerender(glow(0.6, true));
  await waitFor(() => {
    const sample = sampleEffect("voiceGlow");
    expect(sample?.animated).toBe(false);
    expect(sample?.level).toBeCloseTo(0.6, 2);
    expect(sample?.running).toBe(false);
  });
  await mounted.unmount();
});
