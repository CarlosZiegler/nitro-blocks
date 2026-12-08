import { useState, type ReactNode } from "react";
import { View, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import { createValue, useStableCallback, type ActionDetails, type ActionSource, type Controller } from "../../core";
import { EffectHost } from "../../native/effects/effect-view";
import { positive, unit } from "../../native/effects/model";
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
  borderBeamAnimates,
  borderBeamMetrics,
  borderBeamPrimitive,
  borderBeamStage,
  type BorderBeamActions,
  type BorderBeamSize,
  type BorderBeamState,
  type BorderBeamTone,
} from "./primitive";

export type BorderBeamPart = (typeof borderBeamPrimitive.parts)[number];
type BorderBeamStyles = PartStyles<BorderBeamPart, BorderBeamTone, BorderBeamSize, BorderBeamState>;

export type BorderBeamProps = Pick<SharedViewProps, "layout"> & {
  /** Shows the beam. Leave unset with `defaultActive` to let the root own it. */
  active?: boolean;
  defaultActive?: boolean;
  /** Called before the beam turns on or off through the controller; `preventDefault()` declines. */
  onActiveChange?: (active: boolean, details: ActionDetails) => void;
  tone?: BorderBeamTone;
  /** One to four colors along the beam, head first. Overrides `tone`. */
  colors?: readonly ColorValue[];
  size?: BorderBeamSize;
  /** Corner radius of the content the beam follows. Defaults to `radius.card`. */
  radius?: number;
  /** Clock multiplier; 1 is one lap every four seconds. */
  speed?: number;
  /** Opacity of the beam, 0 to 1. */
  strength?: number;
  /** Keeps the beam where it is without hiding it. */
  paused?: boolean;
  /** True keeps the beam still. False cannot restart motion the theme reduced. */
  reducedMotion?: boolean;
  styles?: BorderBeamStyles;
  api?: Controller<BorderBeamActions>;
  /** Name for the agent registry. The beam is decorative, so screen readers never hear it. */
  label?: string;
  /** Registers the beam with the agent registry (read-only); it stays out otherwise. */
  agentId?: string;
  children?: ReactNode;
};

type BorderBeamInstance = { style: PartStyleResolver<BorderBeamPart> };

const parts = createParts<BorderBeamPart, BorderBeamInstance>("BorderBeam");

export function useBorderBeamPart(props: PartProps<BorderBeamPart>, defaultPart: BorderBeamPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useActiveValue(
  active: boolean | undefined,
  defaultActive: boolean,
  onActiveChange: BorderBeamProps["onActiveChange"],
) {
  const latest = { value: active, defaultValue: defaultActive, onValueChange: onActiveChange };
  const props = useStableCallback(() => latest);
  const [store] = useState(() => createValue<boolean>(props, defaultActive));
  const [uncontrolled, setUncontrolled] = useState(defaultActive);
  const change = useStableCallback((next: boolean, source: ActionSource = "api") => {
    const status = store.change(next, source);
    if (status === "accepted" && active === undefined) setUncontrolled(store.get());
    return status;
  });
  return { active: active ?? uncontrolled, change };
}

function Root({
  active: activeProp,
  defaultActive = true,
  onActiveChange,
  tone = "accent",
  colors,
  size = "md",
  radius,
  speed,
  strength = 1,
  paused,
  reducedMotion: reducedMotionProp,
  styles,
  layout,
  api,
  label,
  agentId,
  children,
}: BorderBeamProps) {
  const { active, change } = useActiveValue(activeProp, defaultActive, onActiveChange);
  const appearance = useEffectAppearance({ tone, colors, paused, reducedMotion: reducedMotionProp });
  const { tokens, palette, reducedMotion, dark } = appearance;
  const animated = borderBeamAnimates(active, appearance.animated);
  const state: BorderBeamState = useShallowStable({ active, animated, reducedMotion });
  useEffectController<BorderBeamState, BorderBeamActions>(state, api, (read) => ({
    getState: read,
    setActive: (next, source) => change(next, source),
  }));
  useAgentControl(
    agentId,
    { component: "BorderBeam", role: "status", name: label ?? agentId ?? "BorderBeam", state: { busy: active }, actions: {} },
    { discoverable: agentId !== undefined },
  );
  const styled = usePartStyles(tokens, tone, size, state, undefined, styles);
  const instance = useShallowStable<BorderBeamInstance>({ style: styled.style });
  const root = styled.style("root");
  const beam = styled.style("beam");
  const metrics = borderBeamMetrics[size];
  const bleed = metrics.bleed;
  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        {children}
        <EffectHost
          effect="borderBeam"
          colors={palette}
          animated={animated}
          stage={borderBeamStage(active)}
          transition={reducedMotion ? 0 : tokens.motion.duration.normal}
          speed={positive(speed)}
          strength={unit(strength)}
          extent={metrics.length}
          shapeRadius={radius ?? tokens.radius.card}
          lineWidth={metrics.line}
          inset={bleed}
          dark={dark}
          layout={{ position: "absolute", top: -bleed, right: -bleed, bottom: -bleed, left: -bleed, ...beam.layout }}
          style={beam.style}
        />
      </View>
    </parts.Provider>
  );
}

export const BorderBeam = { Root };
