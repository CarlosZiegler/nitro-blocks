import type { ReactNode } from "react";
import type { ColorValue, SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { EffectHost } from "../../native/effects/effect-view";
import { positive, unit } from "../../native/effects/model";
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
  generationCellSize,
  generationLoaderPrimitive,
  generationLoaderStage,
  generationRevealSeconds,
  type GenerationLoaderActions,
  type GenerationLoaderSize,
  type GenerationLoaderState,
  type GenerationLoaderStatus,
  type GenerationLoaderTone,
} from "./primitive";

export type GenerationLoaderPart = (typeof generationLoaderPrimitive.parts)[number];
type GenerationLoaderStyles = PartStyles<
  GenerationLoaderPart,
  GenerationLoaderTone,
  GenerationLoaderSize,
  GenerationLoaderState
>;

export type GenerationLoaderProps = Pick<SharedViewProps, "layout"> & {
  /** What is being made, e.g. the prompt or "Generated image". */
  label: string;
  /** Spoken while generating, e.g. "Generating". */
  busyLabel?: string;
  status?: GenerationLoaderStatus;
  /** Seconds the mosaic takes to dissolve into the content. */
  revealDuration?: number;
  /** Points per mosaic cell, 4 to 32. */
  cellSize?: number;
  tone?: GenerationLoaderTone;
  /** One to four colors for the mosaic. Overrides `tone`. */
  colors?: readonly ColorValue[];
  /** Clock multiplier for the churning mosaic. */
  speed?: number;
  /** Opacity of the mosaic, 0 to 1. */
  strength?: number;
  paused?: boolean;
  /** True keeps the mosaic still and shows the content at once when it completes. */
  reducedMotion?: boolean;
  /** Corner radius of the frame. Defaults to `radius.card`. */
  radius?: number;
  styles?: GenerationLoaderStyles;
  api?: Controller<GenerationLoaderActions>;
  agentId?: string;
  /** The result, usually an image. It may mount before `complete`; it stays blurred under the mosaic. */
  children?: ReactNode;
};

type GenerationLoaderInstance = { style: PartStyleResolver<GenerationLoaderPart> };

const parts = createParts<GenerationLoaderPart, GenerationLoaderInstance>("GenerationLoader");

export function useGenerationLoaderPart(props: PartProps<GenerationLoaderPart>, defaultPart: GenerationLoaderPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const defaults: GenerationLoaderStyles = {
  root: ({ tokens: { colors } }) => ({
    layout: { overflow: "hidden" },
    style: { background: colors.surfaceSecondary },
  }),
  content: () => ({ layout: { flexGrow: 1 } }),
};

function Root({
  label,
  busyLabel,
  status = "generating",
  revealDuration,
  cellSize,
  tone = "spectrum",
  colors,
  speed,
  strength = 1,
  paused,
  reducedMotion: reducedMotionProp,
  radius,
  styles,
  layout,
  api,
  agentId,
  children,
}: GenerationLoaderProps) {
  const appearance = useEffectAppearance({ tone, colors, paused, reducedMotion: reducedMotionProp });
  const { tokens, palette, reducedMotion, dark } = appearance;
  const busy = status === "generating";
  // A dissolved mosaic has nothing left to churn.
  const animated = appearance.animated && busy;
  const state: GenerationLoaderState = useShallowStable({ status, busy, animated, reducedMotion });
  useEffectController<GenerationLoaderState, GenerationLoaderActions>(state, api, (read) => ({ getState: read }));
  useAgentControl(agentId, {
    component: "GenerationLoader",
    role: "image",
    name: label,
    value: status,
    state: { busy },
    actions: {},
  });
  const styled = usePartStyles(tokens, tone, "content", state, defaults, styles);
  const instance = useShallowStable<GenerationLoaderInstance>({ style: styled.style });
  const root = styled.style("root");
  const content = styled.style("content");
  return (
    <parts.Provider instance={instance}>
      <Semantics
        role="image"
        label={label}
        busy={busy}
        busyLabel={busy ? busyLabel : undefined}
        layout={{ ...root.layout, ...layout }}
        style={{ cornerRadius: radius ?? tokens.radius.card, cornerCurve: "continuous", ...root.style }}
      >
        <EffectHost
          effect="generation"
          colors={palette}
          animated={animated}
          stage={generationLoaderStage(status)}
          transition={generationRevealSeconds(reducedMotion, revealDuration)}
          speed={positive(speed)}
          strength={unit(strength)}
          extent={generationCellSize(cellSize)}
          dark={dark}
          layout={content.layout}
          style={content.style}
        >
          {children}
        </EffectHost>
      </Semantics>
    </parts.Provider>
  );
}

export const GenerationLoader = { Root };
