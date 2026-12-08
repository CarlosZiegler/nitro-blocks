import { useMemo, type ReactNode } from "react";
import type { ColorValue, SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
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
  LIQUID_METAL_UNTINTED,
  liquidMetalPrimitive,
  liquidMetalStage,
  type LiquidMetalActions,
  type LiquidMetalSize,
  type LiquidMetalState,
  type LiquidMetalVariant,
} from "./primitive";

export type LiquidMetalPart = (typeof liquidMetalPrimitive.parts)[number];
type LiquidMetalStyles = PartStyles<LiquidMetalPart, LiquidMetalVariant, LiquidMetalSize, LiquidMetalState>;

export type LiquidMetalProps = Pick<SharedViewProps, "layout"> & {
  variant?: LiquidMetalVariant;
  /** Corner radius of the metal shape. Defaults to `radius.control`. */
  radius?: number;
  /** Ring width in points for the `border` variant. */
  borderWidth?: number;
  /** A faint color cast over the metal, e.g. the accent. */
  tint?: ColorValue;
  /** Opacity of the metal, 0 to 1. */
  strength?: number;
  /** Clock multiplier for the flowing reflections; 1 is slow and subtle. */
  speed?: number;
  paused?: boolean;
  /** True keeps the reflections still. False cannot restart motion the theme reduced. */
  reducedMotion?: boolean;
  styles?: LiquidMetalStyles;
  api?: Controller<LiquidMetalActions>;
  /** Name for the agent registry. The metal is decorative, so screen readers never hear it. */
  label?: string;
  /** Registers the surface with the agent registry (read-only); it stays out otherwise. */
  agentId?: string;
  /** Content drawn on the metal. Use `foreground` text: the metal is light in light mode and dark in dark mode. */
  children?: ReactNode;
};

type LiquidMetalInstance = { style: PartStyleResolver<LiquidMetalPart> };

const parts = createParts<LiquidMetalPart, LiquidMetalInstance>("LiquidMetal");

export function useLiquidMetalPart(props: PartProps<LiquidMetalPart>, defaultPart: LiquidMetalPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  variant = "fill",
  radius,
  borderWidth = 1.5,
  tint,
  strength = 1,
  speed,
  paused,
  reducedMotion: reducedMotionProp,
  styles,
  layout,
  api,
  label,
  agentId,
  children,
}: LiquidMetalProps) {
  const { tokens, reducedMotion, animated, dark } = useEffectAppearance({
    tone: "neutral",
    paused,
    reducedMotion: reducedMotionProp,
  });
  const state: LiquidMetalState = useShallowStable({ variant, animated, reducedMotion });
  useEffectController<LiquidMetalState, LiquidMetalActions>(state, api, (read) => ({ getState: read }));
  useAgentControl(
    agentId,
    { component: "LiquidMetal", role: "group", name: label ?? agentId ?? "LiquidMetal", actions: {} },
    { discoverable: agentId !== undefined },
  );
  const styled = usePartStyles(tokens, variant, "content", state, undefined, styles);
  const instance = useShallowStable<LiquidMetalInstance>({ style: styled.style });
  const root = styled.style("root");
  const colors = useMemo(() => [tint ?? LIQUID_METAL_UNTINTED], [tint]);
  return (
    <parts.Provider instance={instance}>
      <EffectHost
        effect="liquidMetal"
        colors={colors}
        animated={animated}
        stage={liquidMetalStage(variant)}
        speed={positive(speed)}
        strength={unit(strength)}
        shapeRadius={radius ?? tokens.radius.control}
        lineWidth={borderWidth}
        dark={dark}
        layout={{ ...root.layout, ...layout }}
        style={root.style}
      >
        {children}
      </EffectHost>
    </parts.Provider>
  );
}

export const LiquidMetal = { Root };
