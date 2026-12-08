import { createContext, memo, useContext, useId, useMemo, useState, type ReactNode } from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import { useStableCallback, type ChangeStatus, type Controller } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { CarouselHost } from "../../native/media/carousel-host";
import type { CarouselMoveReason, StripDirection } from "../../native/media/NativeCarousel.nitro";
import type { PageIndicatorSelectReason } from "../../native/media/NativePageIndicator.nitro";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme, type ResolvedThemeTokens } from "../../theme";
import { IndicatorDots } from "./page-indicator";
import type { PageIndicatorSize, PageIndicatorVariant } from "./page-indicator-model";
import {
  carouselValueText,
  defaultPositionLabel,
  itemStart,
  mountedRange,
  realIndex,
  resolveItemWidth,
  type CarouselAccessibilityMode,
  type CarouselActions,
  type CarouselAlign,
  type CarouselChangeDetails,
  type CarouselEffect,
  type CarouselGeometry,
  type CarouselItemWidth,
  type CarouselSize,
  type CarouselSnap,
  type CarouselState,
  type CarouselVariant,
} from "./primitive";
import { carouselStyles, pageIndicatorStyles, type CarouselPart, type CarouselStyles, type PageIndicatorStyles } from "./styles";
import { useCarousel } from "./use-carousel";

export type CarouselItemInfo = { index: number; selected: boolean };

export type CarouselProps<Item> = {
  /** The carousel's spoken and agent name, e.g. "Featured trips". */
  label: string;
  items: readonly Item[];
  /** A stable key per item, e.g. its record id. */
  getKey: (item: Item, index: number) => string;
  renderItem: (item: Item, info: CarouselItemInfo) => ReactNode;
  /** Spoken name of an item, read with its position. */
  itemLabel?: (item: Item, index: number) => string;
  /** Spoken position, 1-based. Defaults to "2 / 5". Pass a localized string such as "2 of 5". */
  positionLabel?: (position: number, count: number) => string;
  value?: number;
  defaultValue?: number;
  onValueChange?: (index: number, details: CarouselChangeDetails) => void;
  /** The strip came to rest on an item. */
  onSettle?: (index: number) => void;
  /** Double tap on the adjustable carousel, or TalkBack's click, opens the current item. */
  onItemPress?: (item: Item, index: number) => void;
  disabled?: boolean;
  /** Points or a share of the viewport. Defaults to `"100%"`; less shows a peek of the neighbours. */
  itemWidth?: CarouselItemWidth | ((item: Item, index: number) => CarouselItemWidth);
  /** Space between items in points. Defaults to `spacing.md`. */
  gap?: number;
  /** Defaults to `center`. */
  align?: CarouselAlign;
  /** Leading and trailing space for `align="start"`. Defaults to `spacing.lg`. */
  inset?: number;
  /** Height of the strip in points. Defaults to 220. */
  height?: number;
  /** Swiping past the last item continues with the first. Defaults to false. */
  loop?: boolean;
  /** Seconds between automatic advances. Off by default and whenever motion is reduced. */
  autoplayInterval?: number;
  /** Defaults to `none`. Reduced motion turns effects off. */
  effect?: CarouselEffect;
  /** 0…1. Defaults to 1. */
  effectIntensity?: number;
  /** Defaults to `page`. */
  snap?: CarouselSnap;
  /** Items mounted on each side of the visible ones. Defaults to 2. */
  windowSize?: number;
  /** Defaults to `auto`, the platform layout direction. */
  direction?: StripDirection;
  /** Defaults to `adjustable`. */
  accessibilityMode?: CarouselAccessibilityMode;
  /** VoiceOver hint of the adjustable carousel. */
  accessibilityHint?: string;
  api?: Controller<CarouselActions>;
  agentId?: string;
  styles?: CarouselStyles;
  layout?: SharedViewProps["layout"];
  /** Custom anatomy: `Carousel.Viewport` and `Carousel.Indicator`. Defaults to both. */
  children?: ReactNode;
};

type Instance = {
  tokens: ResolvedThemeTokens;
  style: PartStyleResolver<CarouselPart>;
  styles?: CarouselStyles;
  state: CarouselState;
  linkId: string;
  label: string;
  count: number;
  loop: boolean;
  direction: StripDirection;
  adjustable: boolean;
  positionLabel: (position: number, count: number) => string;
  selectFromIndicator(index: number): ChangeStatus;
  viewport: ReactNode;
};

const parts = createParts<CarouselPart, Instance>("Carousel");

/** Resolve a part's style inside `Carousel.Root`, for custom children that opt in with `part`. */
export function useCarouselPart(props: PartProps<CarouselPart>, defaultPart: CarouselPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  const item = useContext(ItemContext);
  return part === "item" && item ? item(part) : instance.style(part);
}

const ItemContext = createContext<PartStyleResolver<CarouselPart> | undefined>(undefined);

function Root<Item>(props: CarouselProps<Item>) {
  const theme = useTheme();
  const { tokens, reducedMotion } = theme;
  const {
    label,
    items,
    getKey,
    renderItem,
    itemLabel,
    positionLabel = defaultPositionLabel,
    onSettle,
    onItemPress,
    itemWidth = "100%",
    gap = tokens.spacing.md,
    align = "center",
    inset = tokens.spacing.lg,
    height,
    loop = false,
    autoplayInterval,
    effect = "none",
    effectIntensity = 1,
    snap = "page",
    windowSize = 2,
    direction = "auto",
    accessibilityMode = "adjustable",
    accessibilityHint,
    styles,
    layout,
    children,
  } = props;
  const count = items.length;
  const [viewport, setViewport] = useState(0);
  const widths = useMemo(
    () =>
      items.map((item, index) =>
        resolveItemWidth(typeof itemWidth === "function" ? itemWidth(item, index) : itemWidth, viewport),
      ),
    [items, itemWidth, viewport],
  );
  const optionLabels = useMemo(
    () => (itemLabel && count <= 100 ? items.map((item, index) => itemLabel(item, index)) : undefined),
    [items, itemLabel, count],
  );
  const carousel = useCarousel(
    {
      value: props.value,
      defaultValue: props.defaultValue,
      disabled: props.disabled,
      onValueChange: props.onValueChange,
      count,
      label,
      loop,
      autoplayInterval,
      api: props.api,
      agentId: props.agentId,
      optionLabels,
    },
    { widths, gap, viewport, align, inset, loop },
  );
  const { index, geometry, playing } = carousel;
  const disabled = props.disabled ?? false;
  const state: CarouselState = { index, count, disabled, playing: playing && Boolean(autoplayInterval), selected: false };
  const { style } = usePartStyles(tokens, "default" as CarouselVariant, "md" as CarouselSize, state, carouselStyles, styles, "carousel");

  const linkId = useId();
  const adjustable = accessibilityMode === "adjustable";
  const values = useMemo(
    () =>
      adjustable
        ? items.map((item, position) => carouselValueText(itemLabel?.(item, position), positionLabel(position + 1, count)))
        : [],
    [adjustable, items, itemLabel, positionLabel, count],
  );

  const onIndexChange = useStableCallback((target: number, reason: CarouselMoveReason) => {
    carousel.nativeIndexChange(target, reason);
  });
  const onVisibleRangeChange = useStableCallback((first: number, last: number) => {
    carousel.setVisible(first, last);
  });
  const onViewportChange = useStableCallback((width: number) => {
    setViewport((previous) => (Math.abs(previous - width) < 0.5 ? previous : width));
  });
  const settled = useStableCallback((target: number) => {
    onSettle?.(realIndex(target, count));
  });
  const activate = useStableCallback(() => {
    const item = items[index];
    if (item !== undefined) onItemPress?.(item, index);
  });

  const viewportStyle = style("viewport");
  const viewportLayout = useMemo(
    () => ({ ...viewportStyle.layout, ...(height === undefined ? {} : { height }) }),
    [viewportStyle.layout, height],
  );
  const range = mountedRange(carousel.visible, windowSize, geometry.virtualCount);
  const strip = (
    <CarouselHost
      ref={carousel.host}
      layout={viewportLayout}
      style={viewportStyle.style}
      snapOffsets={geometry.snapOffsets}
      cycleLength={geometry.cycleLength}
      virtualCount={geometry.virtualCount}
      contentLength={geometry.contentLength}
      restingIndex={carousel.virtual.current}
      direction={direction}
      effect={reducedMotion ? "none" : effect}
      effectIntensity={Math.min(Math.max(effectIntensity, 0), 1)}
      snap={snap}
      autoplayInterval={reducedMotion || !playing || disabled ? 0 : Math.max(autoplayInterval ?? 0, 0)}
      reducedMotion={reducedMotion}
      springDuration={tokens.motion.spring.smooth.duration}
      springDamping={tokens.motion.spring.smooth.dampingRatio}
      scrollEnabled={!disabled}
      accessibilityMode={accessibilityMode}
      accessibilityText={label}
      accessibilityValues={values}
      accessibilityHintText={accessibilityHint}
      linkId={linkId}
      onIndexChange={onIndexChange}
      onVisibleRangeChange={onVisibleRangeChange}
      onViewportChange={onViewportChange}
      onSettle={settled}
      onActivate={onItemPress ? activate : undefined}
    >
      <Items
        geometry={geometry}
        first={range[0]}
        last={range[1]}
        items={items}
        getKey={getKey}
        renderItem={renderItem}
        index={index}
        tokens={tokens}
        styles={styles}
        disabled={disabled}
        playing={state.playing}
        loop={loop}
      />
    </CarouselHost>
  );

  const instance = useMemo<Instance>(
    () => ({
      tokens,
      style,
      styles,
      state,
      linkId,
      label,
      count,
      loop,
      direction,
      adjustable,
      positionLabel,
      selectFromIndicator: carousel.selectFromIndicator,
      viewport: strip,
    }),
    // The strip element is rebuilt each render; the instance follows it.
    [tokens, style, styles, index, count, disabled, playing, linkId, label, loop, direction, adjustable, positionLabel, strip],
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  return (
    <parts.Provider instance={instance}>
      <View layout={merged} style={root.style}>
        {children ?? (
          <>
            <Viewport />
            {count > 1 ? <Indicator /> : null}
          </>
        )}
      </View>
    </parts.Provider>
  );
}

type ItemsProps<Item> = {
  geometry: CarouselGeometry;
  first: number;
  last: number;
  items: readonly Item[];
  getKey: (item: Item, index: number) => string;
  renderItem: (item: Item, info: CarouselItemInfo) => ReactNode;
  index: number;
  tokens: ResolvedThemeTokens;
  styles?: CarouselStyles;
  disabled: boolean;
  playing: boolean;
  loop: boolean;
};

/** The mounted window of items, each at its position in the scroll content. */
function Items<Item>({ geometry, first, last, items, getKey, renderItem, index, tokens, styles, disabled, playing, loop }: ItemsProps<Item>) {
  const slots: ReactNode[] = [];
  for (let virtual = first; virtual <= last; virtual += 1) {
    const position = realIndex(virtual, geometry.count);
    const item = items[position];
    if (item === undefined) continue;
    const cycle = Math.floor(virtual / Math.max(geometry.count, 1));
    const key = loop ? `${cycle}:${getKey(item, position)}` : getKey(item, position);
    slots.push(
      <Slot
        key={key}
        left={itemStart(geometry, virtual)}
        width={geometry.widths[position] ?? 0}
        selected={position === index}
        index={position}
        count={geometry.count}
        tokens={tokens}
        styles={styles}
        disabled={disabled}
        playing={playing}
      >
        {renderItem(item, { index: position, selected: position === index })}
      </Slot>,
    );
  }
  return <>{slots}</>;
}

/**
 * One item frame: an outer view the native strip scales and mirrors, and an inner layer it shifts
 * for the parallax effect. Items keep their content size; the frame clips it.
 */
const Slot = memo(function Slot({
  left,
  width,
  selected,
  index,
  count,
  tokens,
  styles,
  disabled,
  playing,
  children,
}: {
  left: number;
  width: number;
  selected: boolean;
  index: number;
  count: number;
  tokens: ResolvedThemeTokens;
  styles?: CarouselStyles;
  disabled: boolean;
  playing: boolean;
  children: ReactNode;
}) {
  const { style } = usePartStyles(
    tokens,
    "default" as CarouselVariant,
    "md" as CarouselSize,
    { index, count, disabled, playing, selected } satisfies CarouselState,
    carouselStyles,
    styles,
    "carousel",
  );
  const item = style("item");
  const layout = useMemo(
    () => ({ ...item.layout, position: "absolute", left, top: 0, bottom: 0, width, overflow: "hidden" }) as const,
    [item.layout, left, width],
  );
  return (
    <ItemContext.Provider value={style}>
      <View layout={layout} style={item.style}>
        <View layout={fill}>{children}</View>
      </View>
    </ItemContext.Provider>
  );
});

const fill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;

/** The native strip. Place it inside a custom `Carousel.Root` anatomy. */
function Viewport(props: PartProps<CarouselPart>) {
  const { instance } = parts.usePart(props, "viewport");
  return <>{instance.viewport}</>;
}

export type CarouselIndicatorProps = PartProps<CarouselPart> & {
  /** Defaults to `stretch`. */
  variant?: PageIndicatorVariant;
  /** Defaults to `md`. */
  size?: PageIndicatorSize;
  /** Dots drawn at most. Defaults to 7. */
  maxVisible?: number;
  /** Tapping a dot selects its item. Defaults to true. */
  interactive?: boolean;
  /** Dot styles, as for `PageIndicator.Root`. */
  dotStyles?: PageIndicatorStyles;
};

/**
 * The page indicator linked to this carousel. It follows the strip's position on every display
 * frame natively, so the active dot stretches and slides with the finger.
 */
function Indicator({ variant = "stretch", size = "md", maxVisible = 7, interactive = true, dotStyles, ...props }: CarouselIndicatorProps) {
  const { instance, part } = parts.usePart(props, "indicator");
  const { tokens } = useTheme();
  const { index, count, disabled } = instance.state;
  const { style } = usePartStyles(tokens, variant, size, { index, count, disabled }, pageIndicatorStyles, dotStyles, "pageIndicator");
  const values = useMemo(
    () =>
      instance.adjustable
        ? []
        : Array.from({ length: count }, (_, page) => instance.positionLabel(page + 1, count)),
    [instance.adjustable, instance.positionLabel, count],
  );
  const onSelect = useStableCallback((target: number, reason: PageIndicatorSelectReason) => {
    const status = instance.selectFromIndicator(target);
    if (reason === "tap" && (status === "accepted" || status === "requested")) selectionChanged();
  });
  const { layout } = instance.style(part);
  return (
    <IndicatorDots
      style={style}
      count={count}
      progress={index}
      linkId={instance.linkId}
      loops={instance.loop}
      variant={variant}
      size={size}
      maxVisible={maxVisible}
      direction={instance.direction}
      interactive={interactive && !disabled}
      hidden={instance.adjustable}
      label={instance.label}
      values={values}
      layout={layout}
      onSelect={onSelect}
    />
  );
}

export const Carousel = { Root, Viewport, Indicator };
