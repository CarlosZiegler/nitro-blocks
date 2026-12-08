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
import { Semantics } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
} from "../../parts";
import {
  VOICE_RING_RADIUS,
  voiceRingBusy,
  voiceRingMetrics,
  voiceRingPrimitive,
  voiceRingStage,
  type VoiceRingActions,
  type VoiceRingSize,
  type VoiceRingState,
  type VoiceRingStatus,
  type VoiceRingTone,
} from "./primitive";

export type VoiceRingPart = (typeof voiceRingPrimitive.parts)[number];
type VoiceRingStyles = PartStyles<VoiceRingPart, VoiceRingTone, VoiceRingSize, VoiceRingState>;

export type VoiceRingProps = Pick<SharedViewProps, "layout"> & {
  /** What the ring stands for, e.g. "Voice conversation". */
  label: string;
  /** Spoken while the ring is processing, e.g. "Thinking". */
  busyLabel?: string;
  status?: VoiceRingStatus;
  /** Audio level from the app, 0 to 1. Used when `audioSource` is omitted or `manual`. */
  level?: number;
  /** Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1) for manual audio sources. */
  bands?: VoiceAudioBands;
  /** Audio source mode: `manual` (default, uses `level`/`bands`) or `playback` (analyses native audio playback). */
  audioSource?: VoiceAudioSource;
  size?: VoiceRingSize;
  tone?: VoiceRingTone;
  /** One to four colors around the ring. Overrides `tone`. */
  colors?: readonly ColorValue[];
  /** Opacity of the ring, 0 to 1. */
  strength?: number;
  /** Clock multiplier for the drift and the processing highlight. */
  speed?: number;
  /** Seconds the ring takes to open up with the voice. */
  attack?: number;
  /** Seconds the ring takes to settle back. */
  release?: number;
  paused?: boolean;
  /** True keeps the ring still; it still thickens with the level. */
  reducedMotion?: boolean;
  styles?: VoiceRingStyles;
  api?: Controller<VoiceRingActions>;
  agentId?: string;
};

type VoiceRingInstance = { style: PartStyleResolver<VoiceRingPart> };

const parts = createParts<VoiceRingPart, VoiceRingInstance>("VoiceRing");

export function useVoiceRingPart(props: PartProps<VoiceRingPart>, defaultPart: VoiceRingPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const defaults: VoiceRingStyles = {
  root: ({ size }) => ({ layout: { width: voiceRingMetrics[size].size, height: voiceRingMetrics[size].size } }),
  ring: () => ({ layout: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } }),
};

function Root({
  label,
  busyLabel,
  status = "idle",
  level = 0,
  bands,
  audioSource,
  size = "md",
  tone = "spectrum",
  colors,
  strength = 1,
  speed,
  attack,
  release,
  paused,
  reducedMotion: reducedMotionProp,
  styles,
  layout,
  api,
  agentId,
}: VoiceRingProps) {
  const { tokens, palette, reducedMotion, animated, dark } = useEffectAppearance({
    tone,
    colors,
    paused,
    reducedMotion: reducedMotionProp,
  });
  const busy = voiceRingBusy(status);
  const state: VoiceRingState = useShallowStable({ status, busy, animated, reducedMotion });
  useEffectController<VoiceRingState, VoiceRingActions>(state, api, (read) => ({ getState: read }));
  useAgentControl(agentId, {
    component: "VoiceRing",
    role: "status",
    name: label,
    value: status,
    state: { busy },
    actions: {},
  });
  const styled = usePartStyles(tokens, tone, size, state, defaults, styles);
  const instance = useShallowStable<VoiceRingInstance>({ style: styled.style });
  const root = styled.style("root");
  const ring = styled.style("ring");
  const envelope = voiceEnvelope(attack, release);
  const clampedBands = useShallowStable(voiceBands(bands));
  const audio = resolveVoiceAudioSource(audioSource, status === "listening");
  return (
    <parts.Provider instance={instance}>
      <Semantics
        role="image"
        label={label}
        busy={busy}
        busyLabel={busy ? busyLabel : undefined}
        layout={{ ...root.layout, ...layout }}
        style={root.style}
      >
        <EffectHost
          effect="voiceRing"
          colors={palette}
          animated={animated}
          stage={voiceRingStage(status)}
          transition={reducedMotion ? 0 : tokens.motion.duration.slow}
          speed={positive(speed)}
          strength={unit(strength)}
          extent={VOICE_RING_RADIUS}
          lineWidth={voiceRingMetrics[size].line}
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
          layout={ring.layout}
          style={ring.style}
        />
      </Semantics>
    </parts.Provider>
  );
}

export const VoiceRing = { Root };
