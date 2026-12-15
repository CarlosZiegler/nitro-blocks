import { type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { EffectHost } from "../../native/effects/effect-view";
import {
  positive,
  resolveVoiceAudioSource,
  unit,
  voiceBands,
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
  thinkingOrbBusy,
  thinkingOrbLevel,
  thinkingOrbPrimitive,
  thinkingOrbSizes,
  thinkingOrbStage,
  type ThinkingOrbActions,
  type ThinkingOrbSize,
  type ThinkingOrbState,
  type ThinkingOrbStatus,
  type ThinkingOrbTone,
} from "./primitive";

export type ThinkingOrbPart = (typeof thinkingOrbPrimitive.parts)[number];
type ThinkingOrbStyles = PartStyles<ThinkingOrbPart, ThinkingOrbTone, ThinkingOrbSize, ThinkingOrbState>;

export type ThinkingOrbProps = Pick<SharedViewProps, "layout"> & {
  /** Who or what the orb stands for, e.g. the assistant's name. */
  label: string;
  /** Spoken while the orb is thinking, e.g. "Thinking". */
  busyLabel?: string;
  status?: ThinkingOrbStatus;
  /** Voice level, 0 to 1, while `speaking`. The orb eases toward it natively. */
  level?: number;
  /** Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1) while `speaking`. */
  bands?: VoiceAudioBands;
  /** Audio source mode: `manual` (default, uses `level`/`bands`) or `playback` (analyses native audio playback while `speaking`). */
  audioSource?: VoiceAudioSource;
  size?: ThinkingOrbSize;
  tone?: ThinkingOrbTone;
  /** One to four colors swirling inside the orb. Overrides `tone`. */
  colors?: readonly ColorValue[];
  /** Clock multiplier; 1 is the designed pace. */
  speed?: number;
  /** Opacity of the orb, 0 to 1. */
  strength?: number;
  paused?: boolean;
  /** True keeps the orb still. False cannot restart motion the theme reduced. */
  reducedMotion?: boolean;
  styles?: ThinkingOrbStyles;
  api?: Controller<ThinkingOrbActions>;
  agentId?: string;
};

type ThinkingOrbInstance = { style: PartStyleResolver<ThinkingOrbPart> };

const parts = createParts<ThinkingOrbPart, ThinkingOrbInstance>("ThinkingOrb");

export function useThinkingOrbPart(props: PartProps<ThinkingOrbPart>, defaultPart: ThinkingOrbPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const defaults: ThinkingOrbStyles = {
  root: ({ size }) => ({ layout: { width: thinkingOrbSizes[size], height: thinkingOrbSizes[size] } }),
  orb: () => ({ layout: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } }),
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
  speed,
  strength = 1,
  paused,
  reducedMotion: reducedMotionProp,
  styles,
  layout,
  api,
  agentId,
}: ThinkingOrbProps) {
  const { tokens, palette, reducedMotion, animated, dark } = useEffectAppearance({
    tone,
    colors,
    paused,
    reducedMotion: reducedMotionProp,
  });
  const busy = thinkingOrbBusy(status);
  const state: ThinkingOrbState = useShallowStable({ status, busy, animated, reducedMotion });
  useEffectController<ThinkingOrbState, ThinkingOrbActions>(state, api, (read) => ({ getState: read }));
  useAgentControl(agentId, {
    component: "ThinkingOrb",
    role: "status",
    name: label,
    value: status,
    state: { busy },
    actions: {},
  });
  const styled = usePartStyles(tokens, tone, size, state, defaults, styles);
  const instance = useShallowStable<ThinkingOrbInstance>({ style: styled.style });
  const root = styled.style("root");
  const orb = styled.style("orb");
  const clampedBands = useShallowStable(status === "speaking" ? voiceBands(bands) : []);
  const audio = resolveVoiceAudioSource(audioSource, status === "speaking");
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
          effect="orb"
          colors={palette}
          animated={animated}
          stage={thinkingOrbStage(status)}
          transition={reducedMotion ? 0 : tokens.motion.duration.slow}
          speed={positive(speed)}
          strength={unit(strength)}
          level={thinkingOrbLevel(status, unit(level))}
          bands={clampedBands}
          audioMode={audio.audioMode}
          audioSource={audio.audioSource}
          audioPlaying={audio.audioPlaying}
          audioLoop={audio.audioLoop}
          audioChannel={audio.audioChannel}
          onAudioState={audio.onAudioState}
          attack={reducedMotion ? 0 : 0.06}
          release={reducedMotion ? 0 : 0.25}
          dark={dark}
          layout={orb.layout}
          style={orb.style}
        />
      </Semantics>
    </parts.Provider>
  );
}

export const ThinkingOrb = { Root };
