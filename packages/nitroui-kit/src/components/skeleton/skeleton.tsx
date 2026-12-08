import { createContext, memo, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { View, type LayoutLength, type SharedViewProps } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import { PulseHost } from "../../native/skeleton/pulse-host";
import { ShimmerHost } from "../../native/skeleton/shimmer-view";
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
import { reducedMotionFor, useTheme } from "../../theme";
import {
  resolveGroupedSkeleton,
  shouldAnimateSkeleton,
  shouldRenderSkeletonPlaceholder,
  skeletonGroupChrome,
  skeletonLineWidths,
  skeletonOwnsPresentation,
  skeletonPrimitive,
  type SkeletonActions,
  type SkeletonAnimation,
  type SkeletonSize,
  type SkeletonState,
  type SkeletonVariant,
} from "./primitive";

export type SkeletonPart = (typeof skeletonPrimitive.parts)[number];
type SkeletonStyles = PartStyles<SkeletonPart, SkeletonVariant, SkeletonSize, SkeletonState>;
type SkeletonStyleContext = StyleContext<SkeletonVariant, SkeletonSize, SkeletonState>;

export type SkeletonProps = Pick<SharedViewProps, "layout"> & {
  label: string;
  busyLabel?: string;
  variant?: SkeletonVariant;
  count?: number;
  loading?: boolean;
  /** Opacity pulse, or the highlight sweep. A group owns this for every root inside it. */
  animation?: SkeletonAnimation;
  /** True keeps this placeholder still. False cannot restart motion the theme reduced. */
  reducedMotion?: boolean;
  styles?: SkeletonStyles;
  api?: Controller<SkeletonActions>;
  agentId?: string;
  children?: ReactNode;
};

export type SkeletonGroupProps = Pick<SharedViewProps, "layout"> & {
  label: string;
  busyLabel?: string;
  loading?: boolean;
  /** One motion for every root in the group. A nested group keeps the parent's choice. */
  animation?: SkeletonAnimation;
  api?: Controller<SkeletonActions>;
  agentId?: string;
  children?: ReactNode;
};

type SkeletonInstance = {
  context: SkeletonStyleContext;
  style: PartStyleResolver<SkeletonPart>;
};

type GroupValue = SkeletonState;

const GroupContext = createContext<GroupValue | undefined>(undefined);
const parts = createParts<SkeletonPart, SkeletonInstance>("Skeleton");

const defaults: SkeletonStyles = {
  root: ({ tokens: { colors, radius, spacing }, variant }) => {
    if (variant === "row") {
      return {
        layout: { borderWidth: 1, overflow: "hidden" },
        style: {
          background: colors.surface,
          borderColor: colors.separator,
          cornerRadius: radius.card,
          cornerCurve: "continuous",
        },
      };
    }
    if (variant === "card") {
      return {
        layout: { borderWidth: 1, padding: spacing.lg, gap: spacing.md },
        style: {
          background: colors.surface,
          borderColor: colors.separator,
          cornerRadius: radius.card,
          cornerCurve: "continuous",
        },
      };
    }
    return { layout: { gap: spacing.sm } };
  },
  shape: ({ tokens: { colors, radius } }) => ({
    layout: { width: 32, height: 32 },
    style: { background: colors.surfaceTertiary, cornerRadius: radius.sm, cornerCurve: "continuous" },
  }),
  rect: ({ tokens: { colors, radius } }) => ({
    layout: { width: "100%", height: 12 },
    style: { background: colors.surfaceTertiary, cornerRadius: radius.sm, cornerCurve: "continuous" },
  }),
  circle: ({ tokens: { colors } }) => ({
    layout: { width: 40, height: 40 },
    style: { background: colors.surfaceTertiary, cornerRadius: 20 },
  }),
  line: ({ tokens: { colors } }) => ({
    layout: { width: "100%", height: 12 },
    style: { background: colors.surfaceTertiary, cornerRadius: 6, cornerCurve: "continuous" },
  }),
};

export function useSkeletonPart(props: PartProps<SkeletonPart>, defaultPart: SkeletonPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useSkeletonController(state: SkeletonState, api?: Controller<SkeletonActions>) {
  const latestState = useRef(state);
  useLayoutEffect(() => {
    latestState.current = state;
  });
  const controller = useMemo<SkeletonActions>(() => ({ getState: () => latestState.current }), []);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);
}

function SkeletonAgentNode({
  agentId,
  label,
  busyLabel,
  loading,
}: {
  agentId?: string;
  label: string;
  busyLabel?: string;
  loading: boolean;
}) {
  useAgentControl(agentId, {
    component: "Skeleton",
    role: "status",
    name: label,
    value: busyLabel ?? null,
    state: { busy: loading },
    actions: {},
  });
  return null;
}

function Shimmer({ animated }: { animated: boolean }) {
  const { scheme, tokens } = useTheme();
  if (!animated) return null;
  return (
    <ShimmerHost
      animating
      cycleDuration={tokens.motion.duration.shimmerCycle}
      highlightColor={scheme === "dark" ? "#FFFFFF29" : "#FFFFFFB8"}
      layout={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" }}
    />
  );
}

function Pulse({ children }: { children: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <PulseHost animating cycleDuration={tokens.motion.duration.shimmerCycle}>
      {children}
    </PulseHost>
  );
}

function Root({
  label,
  busyLabel,
  variant = "row",
  count,
  loading: loadingProp = true,
  animation: animationProp = "pulse",
  reducedMotion: reducedMotionOverride,
  styles,
  layout,
  api,
  agentId,
  children,
}: SkeletonProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const group = useContext(GroupContext);
  // A local value can only ask for more reduction than the theme (system or app) already applies.
  const reducedMotion = reducedMotionFor(group ?? theme, reducedMotionOverride);
  const loading = group ? group.loading : loadingProp;
  const animated = group ? group.animated : shouldAnimateSkeleton(reducedMotion, loading);
  const animation = group ? group.animation : animationProp;
  const state: SkeletonState = useMemo(
    () => ({ loading, animated, reducedMotion, animation }),
    [loading, animated, reducedMotion, animation],
  );
  useSkeletonController(state, api);
  const styled = usePartStyles(tokens, variant, "content", state, defaults, styles, "skeleton");
  const instance = useShallowStable<SkeletonInstance>({
    context: styled.context,
    style: styled.style,
  });

  if (!loading) return <parts.Provider instance={instance}>{children}</parts.Provider>;

  const root = instance.style("root");
  const presetCount = count ?? (variant === "row" ? 2 : variant === "text" ? 3 : 1);
  const own = skeletonOwnsPresentation(group !== undefined);

  return (
    <parts.Provider instance={instance}>
      {own ? (
        <SkeletonAgentNode agentId={agentId} label={label} busyLabel={busyLabel} loading={loading} />
      ) : null}
      <Semantics
        role={own ? "text" : undefined}
        label={own ? label : undefined}
        busy={own ? true : undefined}
        busyLabel={own ? busyLabel : undefined}
        accessibilityHidden={!own}
        layout={{ ...root.layout, ...layout }}
        style={root.style}
      >
        <View layout={{ overflow: "hidden" }}>
          {own && animation === "pulse" && animated ? (
            <Pulse>{children ?? <Preset variant={variant} count={presetCount} />}</Pulse>
          ) : (
            children ?? <Preset variant={variant} count={presetCount} />
          )}
          {own && animation === "shimmer" ? <Shimmer animated={animated} /> : null}
        </View>
      </Semantics>
    </parts.Provider>
  );
}

function Preset({ variant, count }: { variant: SkeletonVariant; count: number }) {
  const { tokens } = useTheme();
  if (variant === "row") {
    return (
      <View>
        {Array.from({ length: Math.max(1, count) }, (_, index) => (
          <View key={index}>
            {index > 0 ? <View layout={{ height: 1 }} style={{ background: tokens.colors.separator }} /> : null}
            <View
              layout={{
                minHeight: 58,
                flexDirection: "row",
                alignItems: "center",
                gap: 13,
                paddingHorizontal: tokens.spacing.lg,
              }}
            >
              <Shape width={30} height={30} radius={8} />
              <View layout={{ flex: 1, gap: tokens.spacing.xs }}>
                <Line width="55%" height={13} />
                <Line width="75%" height={10} />
              </View>
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (variant === "card") {
    return (
      <View layout={{ gap: tokens.spacing.md }}>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
          <Circle size={40} />
          <View layout={{ flex: 1, gap: tokens.spacing.xs }}>
            <Line width="48%" height={14} />
            <Line width="32%" height={11} />
          </View>
        </View>
        <Line width="100%" height={12} />
        <Line width="86%" height={12} />
        <Rect width={96} height={28} radius={14} />
      </View>
    );
  }
  return (
    <View layout={{ gap: tokens.spacing.sm }}>
      {skeletonLineWidths(count).map((width, index) => (
        <Line key={index} width={width} height={12} />
      ))}
    </View>
  );
}

const Shape = memo(function Shape({
  width,
  height,
  radius,
  layout,
  ...props
}: PartProps<SkeletonPart> & {
  width?: LayoutLength;
  height?: LayoutLength;
  radius?: number;
  layout?: SharedViewProps["layout"];
}) {
  const { instance, part } = parts.usePart(props, "shape");
  if (!shouldRenderSkeletonPlaceholder(instance.context.state.loading)) return null;
  const resolved = instance.style(part);
  return (
    <View
      layout={{
        ...resolved.layout,
        ...(width !== undefined ? { width } : undefined),
        ...(height !== undefined ? { height } : undefined),
        ...layout,
      }}
      style={{
        ...resolved.style,
        ...(radius !== undefined ? { cornerRadius: radius } : undefined),
      }}
    />
  );
});

const Line = memo(function Line({
  width,
  height,
  layout,
  ...props
}: PartProps<SkeletonPart> & {
  width?: LayoutLength;
  height?: number;
  layout?: SharedViewProps["layout"];
}) {
  const { instance, part } = parts.usePart(props, "line");
  if (!shouldRenderSkeletonPlaceholder(instance.context.state.loading)) return null;
  const resolved = instance.style(part);
  return (
    <View
      layout={{
        ...resolved.layout,
        ...(width !== undefined ? { width } : undefined),
        ...(height !== undefined ? { height } : undefined),
        ...layout,
      }}
      style={{
        ...resolved.style,
        ...(height !== undefined ? { cornerRadius: Math.round(height / 2) } : undefined),
      }}
    />
  );
});

function Circle({
  size = 40,
  ...props
}: PartProps<SkeletonPart> & { size?: number; layout?: SharedViewProps["layout"] }) {
  return <Shape {...props} part={props.part ?? "circle"} width={size} height={size} radius={size / 2} />;
}

function Rect(props: PartProps<SkeletonPart> & {
  width?: LayoutLength;
  height?: LayoutLength;
  radius?: number;
  layout?: SharedViewProps["layout"];
}) {
  return <Shape {...props} part={props.part ?? "rect"} />;
}

function Group({
  label,
  busyLabel,
  loading: loadingProp = true,
  animation: animationProp = "pulse",
  layout,
  api,
  agentId,
  children,
}: SkeletonGroupProps) {
  const parent = useContext(GroupContext);
  const { tokens, reducedMotion } = useTheme();
  const { state, ownsPresentation } = useMemo(
    () => resolveGroupedSkeleton(parent, loadingProp, reducedMotion, animationProp),
    [parent, loadingProp, reducedMotion, animationProp],
  );
  const chrome = skeletonGroupChrome(ownsPresentation, state.loading);
  useSkeletonController(state, api);
  // One frame in both states. A pulse group keeps the same host mounted, so toggling
  // loading only changes the busy flag and whether that host is breathing. A stateful
  // child keeps its place, and a width on `layout` does not drop.
  const pulseMode = ownsPresentation && state.animation === "pulse";
  const gap = chrome.busy ? tokens.spacing.sm : undefined;
  return (
    <GroupContext.Provider value={state}>
      {chrome.busy ? (
        <SkeletonAgentNode
          agentId={agentId}
          label={label}
          busyLabel={busyLabel}
          loading={state.loading}
        />
      ) : null}
      <Semantics
        role={chrome.busy ? "text" : undefined}
        label={chrome.busy ? label : undefined}
        busy={chrome.busy ? true : undefined}
        busyLabel={chrome.busy ? busyLabel : undefined}
        layout={layout}
      >
        <View layout={!pulseMode && gap !== undefined ? { gap } : undefined}>
          {pulseMode ? (
            <PulseHost
              animating={state.animated && state.loading}
              cycleDuration={tokens.motion.duration.shimmerCycle}
              layout={gap !== undefined ? { gap } : undefined}
            >
              {children}
            </PulseHost>
          ) : (
            children
          )}
          {!pulseMode && chrome.busy && state.animation === "shimmer" ? (
            <Shimmer animated={state.animated} />
          ) : null}
        </View>
      </Semantics>
    </GroupContext.Provider>
  );
}

export const Skeleton = { Root, Group, Shape, Line, Circle, Rect };
