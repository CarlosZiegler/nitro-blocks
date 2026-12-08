import { useEffect, useState } from "react";

export type DemoVoice = {
  /** Overall loudness, 0 to 1. */
  readonly level: number;
  /** Generated `[low, lowMid, highMid, high]` energies, 0 to 1. Undefined while inactive. */
  readonly bands: readonly [number, number, number, number] | undefined;
};

const SILENT: DemoVoice = { level: 0, bands: undefined };

/**
 * A stand-in for a microphone meter or a playback analyser: a generated speech-like signal with a
 * new level and four frequency bands about eight times a second, the rate an app's audio callback
 * would report. No audio is played or recorded; the effect eases between the values natively.
 */
export function useDemoVoice(active: boolean): DemoVoice {
  const [voice, setVoice] = useState<DemoVoice>(SILENT);
  useEffect(() => {
    if (!active) {
      setVoice(SILENT);
      return;
    }
    let phase = 0;
    const timer = setInterval(() => {
      phase += 1;
      // Syllables: a few loud beats, then a short pause.
      const voiced = phase % 9 < 6;
      const level = voiced ? Math.min(1, 0.35 + 0.6 * Math.abs(Math.sin(phase * 1.7))) : 0.05;
      // Vowels carry the lows, consonants the highs; each band drifts at its own rate.
      const band = (rate: number, offset: number, weight: number) =>
        Math.min(1, level * weight * (0.55 + 0.45 * Math.abs(Math.sin(phase * rate + offset))));
      setVoice({
        level,
        bands: [band(0.9, 0, 1), band(1.3, 1.1, 0.85), band(2.1, 2.3, 0.6), band(3.7, 0.7, 0.4)],
      });
    }, 120);
    return () => clearInterval(timer);
  }, [active]);
  return voice;
}

