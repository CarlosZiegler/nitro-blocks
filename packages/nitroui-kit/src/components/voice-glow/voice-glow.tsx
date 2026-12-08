import type { ReactNode } from "react";
import type { ColorValue, SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { EffectHost } from "../../native/effects/effect-view";
import {
  positive,
  resolveVoiceAudioSource,
  unit,
  voiceBands,
  voiceEnvelope,
  type VoiceAudioBands,
  type VoiceAudioSource,
} from "../../native/effects/model";
import { useEffectAppearance, useEffectController } from "../../native/effects/use-effect";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
} from "../../parts";
import {
  voiceGlowPrimitive,
  voiceGlowReach,
  voiceGlowStage,
  type VoiceGlowActions,
  type VoiceGlowSize,
  type VoiceGlowState,
  type VoiceGlowStatus,
  type VoiceGlowTone,
} from "./primitive";

export type VoiceGlowPart = (typeof voiceGlowPrimitive.parts)[number];
type VoiceGlowStyles = PartStyles<VoiceGlowPart, VoiceGlowTone, VoiceGlowSize, VoiceGlowState>;

export type VoiceGlowProps = Pick<SharedViewProps, "layout"> & {
  /** Audio level from the app, 0 to 1. Used when `audioSource` is omitted or `manual`. */
  level?: number;
  /** Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1) for manual audio sources. */
  bands?: VoiceAudioBands;
  /** Audio source mode: `manual` (default, uses `level`/`bands`) or `playback` (analyses native audio playback). */
  audioSource?: VoiceAudioSource;
  status?: VoiceGlowStatus;
  /** How far up the glow reaches at full level, as a fraction of the root's height. */
  reach?: number;
  tone?: VoiceGlowTone;
  /** One to four colors across the glow. Overrides `tone`. */
  colors?: readonly ColorValue[];
  /** Opacity of the glow, 0 to 1. */
  strength?: number;
  /** Clock multiplier for the drifting lobes and the processing sweep. */
  speed?: number;
  /** Seconds the glow takes to rise with the voice. */
  attack?: number;
  /** Seconds the glow takes to fall back. */
  release?: number;
  paused?: boolean;
  /** True keeps the lobes still; the glow still follows the level. */
  reducedMotion?: boolean;
  /** Corner radius the glow is clipped to, e.g. the input bar's. */
  radius?: number;
  styles?: VoiceGlowStyles;
  api?: Controller<VoiceGlowActions>;
  /** Name for the agent registry. The glow is decorative, so screen readers never hear it. */
  label?: string;
  /** Registers the glow with the agent registry (read-only); it stays out otherwise. */
  agentId?: string;
  /** Content drawn above the glow, e.g. the composer. */
  children?: ReactNode;
};

type VoiceGlowInstance = { style: PartStyleResolver<VoiceGlowPart> };

const parts = createParts<VoiceGlowPart, VoiceGlowInstance>("VoiceGlow");

export function useVoiceGlowPart(props: PartProps<VoiceGlowPart>, defaultPart: VoiceGlowPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  level = 0,
  bands,
  audioSource,
  status = "listening",
  reach,
  tone = "spectrum",
  colors,
  strength = 1,
  speed,
  attack,
  release,
  paused,
  reducedMotion: reducedMotionProp,
  radius = 0,
  styles,
  layout,
  api,
  label,
  agentId,
  children,
}: VoiceGlowProps) {
  const { tokens, palette, reducedMotion, animated, dark } = useEffectAppearance({
    tone,
    colors,
    paused,
    reducedMotion: reducedMotionProp,
  });
  const state: VoiceGlowState = useShallowStable({ status, animated, reducedMotion });
  useEffectController<VoiceGlowState, VoiceGlowActions>(state, api, (read) => ({ getState: read }));
  useAgentControl(
    agentId,
    {
      component: "VoiceGlow",
      role: "status",
      name: label ?? agentId ?? "VoiceGlow",
      value: status,
      state: { busy: status === "processing" },
      actions: {},
    },
    { discoverable: agentId !== undefined },
  );
  const styled = usePartStyles(tokens, tone, "fill", state, undefined, styles);
  const instance = useShallowStable<VoiceGlowInstance>({ style: styled.style });
  const root = styled.style("root");
  const envelope = voiceEnvelope(attack, release);
  const clampedBands = useShallowStable(voiceBands(bands));
  const audio = resolveVoiceAudioSource(audioSource, status === "listening");
  return (
    <parts.Provider instance={instance}>
      <EffectHost
        effect="voiceGlow"
        colors={palette}
        animated={animated}
        stage={voiceGlowStage(status)}
        transition={reducedMotion ? 0 : tokens.motion.duration.slow}
        speed={positive(speed)}
        strength={unit(strength)}
        extent={voiceGlowReach(reach)}
        level={unit(level)}
        bands={clampedBands}
        audioMode={audio.audioMode}
        audioSource={audio.audioSource}
        audioPlaying={audio.audioPlaying}
        audioLoop={audio.audioLoop}
        audioChannel={audio.audioChannel}
        onAudioState={audio.onAudioState}
        attack={envelope.attack}
        release={envelope.release}
        dark={dark}
        layout={{ overflow: "hidden", ...root.layout, ...layout }}
        style={{ cornerRadius: radius, ...root.style }}
      >
        {children}
      </EffectHost>
    </parts.Provider>
  );
}

export const VoiceGlow = { Root };
