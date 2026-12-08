import { useMemo } from "react";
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
  gooeyCount,
  gooeyIndex,
  gooeyIndicatorBox,
  gooeyMetrics,
  gooeyPrimitive,
  gooeyStage,
  gooeyValueText,
  type GooeyActions,
  type GooeySize,
  type GooeyState,
  type GooeyTone,
  type GooeyVariant,
} from "./primitive";

export type GooeyPart = (typeof gooeyPrimitive.parts)[number];
type GooeyStyles = PartStyles<GooeyPart, GooeyVariant, GooeySize, GooeyState>;

export type GooeyProps = Pick<SharedViewProps, "layout"> & {
  /** What the indicator tracks or what the loader waits for, e.g. "Onboarding step". */
  label: string;
  variant?: GooeyVariant;
  /** Indicator segments, 1 to 12. */
  count?: number;
  /** Selected segment (0-based). The selection springs natively to it. */
  index?: number;
  /** Spoken position, e.g. "Step 2 of 5". Defaults to "2/5". */
  valueText?: string;
  /** Spoken while the loader runs, e.g. "Loading". */
  busyLabel?: string;
  size?: GooeySize;
  tone?: GooeyTone;
  /** Selected segment (or the loader's first blob) first, then the other colors. Overrides `tone`. */
  colors?: readonly ColorValue[];
  /** Clock multiplier for the loader. */
  speed?: number;
  /** Opacity, 0 to 1. */
  strength?: number;
  paused?: boolean;
  /** True moves the selection without the stretch and keeps the loader still. */
  reducedMotion?: boolean;
  styles?: GooeyStyles;
  api?: Controller<GooeyActions>;
  agentId?: string;
};

type GooeyInstance = { style: PartStyleResolver<GooeyPart> };

const parts = createParts<GooeyPart, GooeyInstance>("Gooey");

export function useGooeyPart(props: PartProps<GooeyPart>, defaultPart: GooeyPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const defaults: GooeyStyles = {
  root: ({ variant, size, state }) => {
    const metrics = gooeyMetrics[size];
    if (variant === "loader") return { layout: { width: metrics.loader, height: metrics.loader } };
    return { layout: gooeyIndicatorBox(state.count, metrics.dot) };
  },
  blobs: () => ({ layout: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } }),
};

function Root({
  label,
  variant = "indicator",
  count: countProp,
  index: indexProp,
  valueText,
  busyLabel,
  size = "md",
  tone = "accent",
  colors,
  speed,
  strength = 1,
  paused,
  reducedMotion: reducedMotionProp,
  styles,
  layout,
  api,
  agentId,
}: GooeyProps) {
  const appearance = useEffectAppearance({ tone, colors, paused, reducedMotion: reducedMotionProp });
  const { tokens, reducedMotion, dark } = appearance;
  const count = gooeyCount(countProp);
  const index = gooeyIndex(indexProp, count);
  const loader = variant === "loader";
  const busy = loader;
  // The indicator has no clock; its springs run on their own and only need a transition.
  const animated = appearance.animated && loader;
  const state: GooeyState = useShallowStable({ variant, count, index, busy, animated, reducedMotion });
  useEffectController<GooeyState, GooeyActions>(state, api, (read) => ({ getState: read }));
  const spoken = loader ? undefined : (valueText ?? gooeyValueText(index, count));
  useAgentControl(agentId, {
    component: "Gooey",
    role: loader ? "status" : "text",
    name: label,
    value: loader ? null : spoken,
    range: loader ? undefined : { min: 0, max: count - 1, step: 1 },
    state: { busy },
    actions: {},
  });
  // The indicator's inactive dots use the track color; a custom list replaces every color.
  const useTrackColor = !loader && (colors?.length ?? 0) <= 1;
  const palette = useMemo(
    () =>
      useTrackColor
        ? [appearance.palette[0]!, tokens.chart.track, appearance.palette[0]!, appearance.palette[0]!]
        : appearance.palette,
    [useTrackColor, appearance.palette, tokens.chart.track],
  );
  const styled = usePartStyles(tokens, variant, size, state, defaults, styles);
  const instance = useShallowStable<GooeyInstance>({ style: styled.style });
  const root = styled.style("root");
  const blobs = styled.style("blobs");
  return (
    <parts.Provider instance={instance}>
      <Semantics
        role="text"
        label={label}
        value={spoken}
        busy={busy}
        busyLabel={busy ? busyLabel : undefined}
        layout={{ ...root.layout, ...layout }}
        style={root.style}
      >
        <EffectHost
          effect="gooey"
          colors={palette}
          animated={animated}
          stage={gooeyStage(variant)}
          transition={reducedMotion ? 0 : tokens.motion.spring.snappy.duration}
          speed={positive(speed)}
          strength={unit(strength)}
          extent={gooeyMetrics[size].dot}
          count={count}
          index={index}
          dark={dark}
          layout={blobs.layout}
          style={blobs.style}
        />
      </Semantics>
    </parts.Provider>
  );
}

export const Gooey = { Root };
