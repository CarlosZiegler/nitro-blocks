import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { ProgressHost } from "../../native/progress/progress-view";
import { Semantics, announce } from "../../native/semantics";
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
  computeProgressState,
  createProgressAnnouncer,
  formatProgressValue,
  mergeProgressHostLayout,
  progressShouldAnimate,
  progressPrimitive,
  type ProgressActions,
  type ProgressIntent,
  type ProgressSize,
  type ProgressState,
  type ProgressVariant,
} from "./primitive";

export type ProgressPart = (typeof progressPrimitive.parts)[number];
type ProgressStyles = PartStyles<ProgressPart, ProgressVariant, ProgressSize, ProgressState>;
type ProgressStyleContext = StyleContext<ProgressVariant, ProgressSize, ProgressState>;

export type ProgressProps = Pick<SharedViewProps, "layout"> & {
  label: string;
  variant?: ProgressVariant;
  size?: ProgressSize;
  intent?: ProgressIntent;
  value?: number;
  min?: number;
  max?: number;
  valueText?: string;
  formatValue?: (state: ProgressState) => string;
  busyLabel?: string;
  animating?: boolean;
  announceUpdates?: boolean;
  onAnnounce?: (message: string) => void;
  styles?: ProgressStyles;
  api?: Controller<ProgressActions>;
  agentId?: string;
  children?: ReactNode;
};

type ProgressInstance = {
  context: ProgressStyleContext;
  style: PartStyleResolver<ProgressPart>;
  label: string;
  valueText: string;
  busyLabel?: string;
  animating: boolean;
};

type TrackContextValue = {
  trackPart: ProgressPart;
  trackLayout?: SharedViewProps["layout"];
};

const parts = createParts<ProgressPart, ProgressInstance>("Progress");
const TrackContext = createContext<TrackContextValue | undefined>(undefined);

const barHeights: Record<ProgressSize, number> = { sm: 4, md: 6, lg: 10 };

const defaults: ProgressStyles = {
  root: ({ tokens: { spacing }, variant }) => ({
    layout:
      variant === "spinner"
        ? { flexDirection: "row", alignItems: "center", gap: spacing.sm }
        : { gap: spacing.xs },
  }),
  track: ({ tokens: { colors }, size }) => ({
    layout: { height: barHeights[size], alignSelf: "stretch" },
    style: { background: colors.default },
  }),
  indicator: ({ tokens: { colors }, state }) => ({
    style: { background: colors[state.intent] },
  }),
  label: ({ tokens, size }) => ({
    text: {
      ...textStyle(tokens, size === "sm" ? "caption1" : "subheadline", tokens.colors.foreground),
      fontWeight: "semibold",
    },
  }),
  value: ({ tokens }) => ({
    text: {
      ...textStyle(tokens, "caption1", tokens.colors.muted),
      fontWeight: "semibold",
    },
  }),
};

export function useProgressPart(props: PartProps<ProgressPart>, defaultPart: ProgressPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root({
  label,
  variant = "bar",
  size = "md",
  intent = "accent",
  value,
  min = 0,
  max = 100,
  valueText,
  formatValue,
  busyLabel,
  animating,
  announceUpdates = false,
  onAnnounce,
  styles,
  layout,
  api,
  agentId,
  children,
}: ProgressProps) {
  const { tokens, reducedMotion } = useTheme();
  const state = useMemo(
    () => computeProgressState({ value, min, max, variant, intent }),
    [value, min, max, variant, intent],
  );
  const resolvedValueText = valueText ?? formatProgressValue(state, formatValue);
  const resolvedAnimating = progressShouldAnimate(reducedMotion, animating);
  const styled = usePartStyles(tokens, variant, size, state, defaults, styles, "progress");

  const latestState = useRef(state);
  const latestAnnounce = useRef(onAnnounce);
  useLayoutEffect(() => {
    latestState.current = state;
    latestAnnounce.current = onAnnounce;
  });

  const controller = useMemo<ProgressActions>(() => ({ getState: () => latestState.current }), []);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const announcer = useRef<ReturnType<typeof createProgressAnnouncer> | undefined>(undefined);
  if (announcer.current === undefined) announcer.current = createProgressAnnouncer();

  useEffect(() => {
    if (!announceUpdates) return;
    if (!announcer.current?.shouldAnnounce(state)) return;
    const message = resolvedValueText ? `${label}, ${resolvedValueText}` : label;
    if (latestAnnounce.current) latestAnnounce.current(message);
    else announce(message);
  }, [announceUpdates, label, resolvedValueText, state]);

  useAgentControl(agentId, {
    component: "Progress",
    role: "progressbar",
    name: label,
    value: state.indeterminate ? null : state.percent,
    text: resolvedValueText || busyLabel,
    state: { busy: state.busy },
    actions: {},
  });

  const instance = useShallowStable<ProgressInstance>({
    context: styled.context,
    style: styled.style,
    label,
    valueText: resolvedValueText,
    busyLabel,
    animating: resolvedAnimating,
  });
  const root = instance.style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...layout }} style={root.style}>
        {children ??
          (state.indeterminate ? (
            <>
              <Indicator />
              <Label />
            </>
          ) : (
            <>
              <View
                layout={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: tokens.spacing.sm,
                }}
              >
                <Label />
                <Value />
              </View>
              <Track>
                <Indicator />
              </Track>
            </>
          ))}
      </View>
    </parts.Provider>
  );
}

function renderNativeProgress(
  instance: ProgressInstance,
  trackPart: ProgressPart,
  indicatorPart: ProgressPart,
  trackLayout?: SharedViewProps["layout"],
  indicatorLayout?: SharedViewProps["layout"],
) {
  const track = instance.style(trackPart);
  const indicator = instance.style(indicatorPart);
  const mode = instance.context.state.indeterminate ? "spinner" : "bar";
  const trackBg = typeof track.style?.background === "string" ? track.style.background : undefined;
  const indicatorBg =
    typeof indicator.style?.background === "string" ? indicator.style.background : undefined;
  return (
    <ProgressHost
      mode={mode}
      progress={instance.context.state.ratio}
      size={instance.context.size}
      animating={instance.animating}
      label={instance.label}
      valueText={instance.valueText || undefined}
      busyLabel={instance.busyLabel}
      trackColor={trackBg}
      indicatorColor={indicatorBg}
      layout={mergeProgressHostLayout({
        mode,
        trackStyleLayout: track.layout,
        indicatorStyleLayout: indicator.layout,
        trackLayout,
        indicatorLayout,
      })}
    />
  );
}

const Track = memo(function Track({
  layout,
  children,
  ...props
}: PartProps<ProgressPart> & Pick<SharedViewProps, "layout"> & { children?: ReactNode }) {
  const { part } = parts.usePart(props, "track");
  const trackContext = useMemo<TrackContextValue>(
    () => ({ trackPart: part, trackLayout: layout }),
    [part, layout],
  );
  return <TrackContext.Provider value={trackContext}>{children ?? <Indicator />}</TrackContext.Provider>;
});

const Indicator = memo(function Indicator({
  layout,
  ...props
}: PartProps<ProgressPart> & Pick<SharedViewProps, "layout">) {
  const trackContext = useContext(TrackContext);
  const { instance, part } = parts.usePart(props, "indicator");
  return renderNativeProgress(
    instance,
    trackContext?.trackPart ?? "track",
    part,
    trackContext?.trackLayout,
    layout,
  );
});

const Label = memo(function Label({ children, ...props }: PartProps<ProgressPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "label");
  const content = children ?? instance.label;
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

const Value = memo(function Value({ children, ...props }: PartProps<ProgressPart> & { children?: string }) {
  const { instance, part } = parts.usePart(props, "value");
  const content = children ?? instance.valueText;
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

export const Progress = { Root, Track, Indicator, Label, Value };
