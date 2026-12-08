import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { processColor, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type ActionSource, type ChangeStatus, type Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { useValueSnapshot } from "../../core/value-store";
import { selectionChanged } from "../../native/actions/haptics";
import { PageIndicatorHost } from "../../native/media/page-indicator-host";
import type { StripDirection } from "../../native/media/NativeCarousel.nitro";
import type { PageIndicatorSelectReason } from "../../native/media/NativePageIndicator.nitro";
import { usePartStyles, type PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { defaultPositionLabel, isCarouselIndex, type CarouselChangeDetails } from "./primitive";
import {
  createIndexValue,
  neighborPage,
  type PageIndicatorActions,
  type PageIndicatorSize,
  type PageIndicatorState,
  type PageIndicatorVariant,
} from "./page-indicator-model";
import { pageIndicatorMetrics, pageIndicatorStyles, pageIndicatorWidth, type PageIndicatorPart, type PageIndicatorStyles } from "./styles";

type DotsProps = {
  style: PartStyleResolver<PageIndicatorPart>;
  count: number;
  progress: number;
  linkId: string;
  loops: boolean;
  variant: PageIndicatorVariant;
  size: PageIndicatorSize;
  maxVisible: number;
  direction: StripDirection;
  interactive: boolean;
  hidden: boolean;
  label: string;
  values: string[];
  layout?: SharedViewProps["layout"];
  onSelect(index: number, reason: PageIndicatorSelectReason): void;
};

/** The native dots, shared by `PageIndicator.Root` and `Carousel.Indicator`. */
export function IndicatorDots({
  style,
  count,
  progress,
  linkId,
  loops,
  variant,
  size,
  maxVisible,
  direction,
  interactive,
  hidden,
  label,
  values,
  layout,
  onSelect,
}: DotsProps) {
  const theme = useTheme();
  const { tokens, reducedMotion } = theme;
  const root = style("root");
  const dot = style("dot");
  const active = style("activeDot");
  const dotSize = typeof dot.layout?.height === "number" ? dot.layout.height : pageIndicatorMetrics[size].dot;
  const activeLength = typeof active.layout?.width === "number" ? active.layout.width : pageIndicatorMetrics[size].active;
  const spacing = pageIndicatorMetrics[size].spacing;
  const width = pageIndicatorWidth(count, maxVisible, variant, { dot: dotSize, active: activeLength, spacing });
  const merged = useMemo(
    () => ({ ...root.layout, width: width + 2 * (typeof root.layout?.paddingHorizontal === "number" ? root.layout.paddingHorizontal : 0), ...layout }),
    [root.layout, width, layout],
  );
  const activeColor = processColor(String(active.style?.background ?? tokens.colors.foreground));
  const inactiveColor = processColor(String(dot.style?.background ?? tokens.colors.muted));
  const { duration, dampingRatio } = tokens.motion.spring.snappy;
  const handleSelect = useStableCallback(onSelect);
  return (
    <PageIndicatorHost
      layout={merged}
      style={root.style}
      count={count}
      progress={progress}
      linkId={linkId}
      loops={loops}
      kind={variant}
      dotSize={dotSize}
      activeLength={variant === "stretch" ? activeLength : dotSize}
      spacing={spacing}
      activeColor={activeColor}
      inactiveColor={inactiveColor}
      maxVisible={Math.max(1, Math.floor(maxVisible))}
      direction={direction}
      reducedMotion={reducedMotion}
      springDuration={duration}
      springDamping={dampingRatio}
      interactive={interactive}
      accessibilityText={hidden ? "" : label}
      accessibilityValues={hidden ? [] : values}
      onSelect={handleSelect}
    />
  );
}

export type PageIndicatorProps = {
  /** Number of pages. */
  count: number;
  /** The control's spoken and agent name, e.g. "Photos". */
  label: string;
  value?: number;
  defaultValue?: number;
  onValueChange?: (index: number, details: CarouselChangeDetails) => void;
  disabled?: boolean;
  /** Spoken position for a page, 1-based, e.g. `(n, total) => t("page", { n, total })`. Defaults to "2 / 5". */
  positionLabel?: (position: number, count: number) => string;
  /** Defaults to `stretch`. */
  variant?: PageIndicatorVariant;
  /** Defaults to `md`. */
  size?: PageIndicatorSize;
  /** Dots drawn at most. Defaults to 7. */
  maxVisible?: number;
  /** Tapping a dot or adjusting with VoiceOver selects a page. Defaults to true. */
  interactive?: boolean;
  /** Next and previous wrap around. Defaults to false. */
  loop?: boolean;
  /** Defaults to `auto`, the platform layout direction. */
  direction?: StripDirection;
  api?: Controller<PageIndicatorActions>;
  agentId?: string;
  styles?: PageIndicatorStyles;
  layout?: SharedViewProps["layout"];
};

/**
 * A standalone page indicator for any paged content: dots that morph to the selected page with a
 * native spring. Inside a `Carousel.Root`, use `Carousel.Indicator`, which follows the strip
 * frame by frame.
 */
function Root({
  count,
  label,
  positionLabel = defaultPositionLabel,
  variant = "stretch",
  size = "md",
  maxVisible = 7,
  interactive = true,
  loop = false,
  direction = "auto",
  api,
  agentId,
  styles,
  layout,
  ...control
}: PageIndicatorProps) {
  const latest = useRef({ ...control, count });
  useLayoutEffect(() => {
    latest.current = { ...control, count };
  });
  const [model] = useState(() => createIndexValue(() => latest.current));
  useLayoutEffect(() => model.reconcile(), [model, count, control.value]);
  const local = useValueSnapshot(model.snapshot);
  const raw = control.value ?? local;
  const index = count <= 0 ? 0 : Math.min(Math.max(raw, 0), count - 1);
  const disabled = control.disabled ?? false;
  const settle = useSettleChange();
  const { tokens } = useTheme();
  const { style } = usePartStyles(
    tokens,
    variant,
    size,
    { index, count, disabled } satisfies PageIndicatorState,
    pageIndicatorStyles,
    styles,
    "pageIndicator",
  );

  const controller = useMemo<PageIndicatorActions>(() => {
    const step = (delta: 1 | -1, source: ActionSource): ChangeStatus => {
      const target = neighborPage(model.get(), delta, latest.current.count, loop);
      return target === undefined ? "unavailable" : model.change(target, source, "indicator");
    };
    return {
      select: (target, source = "api") => model.change(target, source, "indicator"),
      next: (source = "api") => step(1, source),
      previous: (source = "api") => step(-1, source),
    };
  }, [model, loop]);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const actions = useMemo(
    () => ({
      select: action(isCarouselIndex, (target, source) => settle(controller.select(target, source), target, model.get)),
      next: action(noArgs, (_, source) => {
        const target = neighborPage(model.get(), 1, latest.current.count, loop);
        return settle(controller.next(source), target, model.get);
      }),
      previous: action(noArgs, (_, source) => {
        const target = neighborPage(model.get(), -1, latest.current.count, loop);
        return settle(controller.previous(source), target, model.get);
      }),
    }),
    [controller, settle, model, loop],
  );
  useAgentControl(agentId, {
    component: "PageIndicator",
    role: "group",
    name: label,
    get value() {
      return model.get();
    },
    range: { min: 0, max: Math.max(count - 1, 0), step: 1 },
    state: { disabled },
    actions: disabled || !interactive ? undefined : actions,
  });

  const values = useMemo(
    () => Array.from({ length: Math.max(count, 0) }, (_, page) => positionLabel(page + 1, count)),
    [count, positionLabel],
  );
  const onSelect = (target: number, reason: PageIndicatorSelectReason) => {
    const status = model.change(target, "user", "indicator");
    if (reason === "tap" && (status === "accepted" || status === "requested")) selectionChanged();
  };
  return (
    <IndicatorDots
      style={style}
      count={count}
      progress={index}
      linkId=""
      loops={loop}
      variant={variant}
      size={size}
      maxVisible={maxVisible}
      direction={direction}
      interactive={interactive && !disabled}
      hidden={false}
      label={label}
      values={values}
      layout={layout}
      onSelect={onSelect}
    />
  );
}

export const PageIndicator = { Root };
