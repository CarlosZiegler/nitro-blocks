import { ExampleSupport, type EffectSample } from "app-examplesupport";
import { expect, waitFor } from "nitro-ui-harness";

const support = new ExampleSupport();

export function sampleEffect(effect: string): EffectSample | undefined {
  return support.sampleEffect(effect);
}

/** Waits until the native effect has compiled its shaders and the GPU has finished frames. */
export async function waitForFrames(effect: string, frames = 3): Promise<EffectSample> {
  let sample: EffectSample | undefined;
  await waitFor(
    () => {
      sample = support.sampleEffect(effect);
      expect(sample?.frames ?? 0).toBeGreaterThanOrEqual(frames);
    },
    { timeout: 8000 },
  );
  return sample!;
}

/** Waits until the display link has gone quiet, e.g. under reduced motion once values settle. */
export async function waitForIdle(effect: string): Promise<EffectSample> {
  let sample: EffectSample | undefined;
  await waitFor(
    () => {
      sample = support.sampleEffect(effect);
      expect(sample?.running).toBe(false);
    },
    { timeout: 5000 },
  );
  return sample!;
}

/** Reports the mean GPU time per frame so the PR can quote it. */
export function reportGpu(effect: string, sample: EffectSample) {
  console.log(`[effects-perf] ${effect}: ${sample.gpuMilliseconds.toFixed(3)} ms GPU per frame over ${sample.frames} frames`);
}
