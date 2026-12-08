import { memo, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { GaugeHost } from "../../native/gauge/gauge-view";
import { Semantics } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import {
  computeGaugeState,
  formatGaugeDisplay,
  formatGaugeSpoken,
  gaugePixels,
  gaugePrimitive,
  gaugeShouldAnimate,
  type GaugeActions,
  type GaugeIntent,
  type GaugeSize,
  type GaugeState,
} from "./primitive";

export type GaugePart = (typeof gaugePrimitive.parts)[number];
type GaugeStyles = PartStyles<GaugePart, GaugeIntent, GaugeSize, GaugeState>;
type GaugeStyleContext = StyleContext<GaugeIntent, GaugeSize, GaugeState>;

export type GaugeProps = Pick<SharedViewProps, "layout"> & {
  label: string;
  value?: number;
  min?: number;
  max?: number;
  intent?: GaugeIntent;
  size?: GaugeSize;
  valueText?: string;
  formatValue?: (state: GaugeState) => string;
  animating?: boolean;
  styles?: GaugeStyles;
  api?: Controller<GaugeActions>;
  agentId?: string;
  children?: ReactNode;
};

type GaugeInstance = {
  context: GaugeStyleContext;
  style: PartStyleResolver<GaugePart>;
  label: string;
  display: string;
  spoken: string;
  animating: boolean;
};

const parts = createParts<GaugePart, GaugeInstance>("Gauge");

const defaults: GaugeStyles = {
  root: ({ size }) => {
    const pixels = gaugePixels(size);
    return { layout: { width: pixels, height: pixels, alignItems: "center", justifyContent: "center" } };
  },
  ring: ({ tokens, variant }) => ({
    style: { background: tokens.colors.default, borderColor: tokens.colors[variant] },
  }),
  label: ({ tokens, size }) => ({
    text: {
      ...textStyle(tokens, size === "lg" ? "caption1" : "caption2", tokens.colors.muted),
      textAlign: "center",
    },
  }),
  value: ({ tokens, size }) => ({
    text: {
      ...textStyle(
        tokens,
        size === "sm" ? "caption2" : size === "lg" ? "title3" : "headline",
        tokens.colors.foreground,
      ),
      fontWeight: "semibold",
      textAlign: "center",
    },
  }),
};

export function useGaugePart(props: PartProps<GaugePart>, defaultPart: GaugePart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  label,
  value,
  min = 0,
  max = 100,
  intent = "accent",
  size = "md",
  valueText,
  formatValue,
  animating,
  styles,
  layout,
  api,
  agentId,
  children,
}: GaugeProps) {
  const { tokens, reducedMotion } = useTheme();
  const state = useMemo(
    () => computeGaugeState({ value, min, max, intent }),
    [value, min, max, intent],
  );
  const spoken = valueText ?? formatGaugeSpoken(state, formatValue);
  const display = formatGaugeDisplay(state);
  const motion = gaugeShouldAnimate(reducedMotion, animating);
  const styled = usePartStyles(tokens, intent, size, state, defaults, styles, "gauge");

  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  });
  const controller = useMemo<GaugeActions>(() => ({ getState: () => latest.current }), []);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  useAgentControl(agentId, {
    component: "Gauge",
    role: "progressbar",
    name: label,
    value: state.percent,
    text: spoken,
    state: { busy: false },
    actions: {},
  });

  const instance = useShallowStable<GaugeInstance>({
    context: styled.context,
    style: styled.style,
    label,
    display,
    spoken,
    animating: motion,
  });
  const root = instance.style("root");
  const ring = instance.style("ring");
  const trackColor = typeof ring.style?.background === "string" ? ring.style.background : undefined;
  const indicatorColor = typeof ring.style?.borderColor === "string" ? ring.style.borderColor : undefined;

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        <GaugeHost
          progress={state.ratio}
          size={size}
          animating={motion}
          label={label}
          valueText={spoken}
          trackColor={trackColor}
          indicatorColor={indicatorColor}
          layout={{ width: gaugePixels(size), height: gaugePixels(size) }}
        />
        <Semantics
          accessibilityHidden
          layout={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            alignItems: "center",
            justifyContent: "center",
            padding: size === "sm" ? 8 : size === "lg" ? 22 : 16,
          }}
        >
          {children ?? (
            <>
              <Value />
              {size === "sm" ? null : <Label />}
            </>
          )}
        </Semantics>
      </View>
    </parts.Provider>
  );
}

const Label = memo(function Label({ children, ...props }: PartProps<GaugePart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const content = children ?? instance.label;
  if (!content) return null;
  const { text } = instance.style(part);
  return <Text {...text}>{content}</Text>;
});

const Value = memo(function Value({ children, ...props }: PartProps<GaugePart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "value");
  const content = children ?? instance.display;
  if (!content) return null;
  const { text } = instance.style(part);
  return <Text {...text}>{content}</Text>;
});

export const Gauge = { Root, Label, Value };
