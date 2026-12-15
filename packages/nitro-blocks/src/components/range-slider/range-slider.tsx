import {
  isValidElement,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { FieldChrome } from "../../native/editing/field-chrome";
import { fieldRow } from "../../native/editing/field-styles";
import { TextEditor } from "../../native/editing/text-editor";
import type { NativeTextEditor } from "../../native/editing/NativeTextEditor.nitro";
import { Semantics } from "../../native/semantics";
import { hostFontSize } from "../../theme/dynamic-type";
import type { NativeRangeSlider, RangeThumb } from "../../native/selection/NativeRangeSlider.nitro";
import { RangeSliderHost } from "../../native/selection/range-slider-host";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { reducedMotionFor, textStyle, useTheme } from "../../theme";
import {
  clampRangeValue,
  createRangeSliderModel,
  formatRangeBound,
  getRangeSliderBounds,
  normalizeHistogram,
  parseRangeInput,
  rangeSliderPrimitive,
  type RangeFormatContext,
  type RangeSliderActions,
  type RangeSliderOptions,
  type RangeSliderSize,
  type RangeSliderState,
  type RangeSliderVariant,
  type RangeValue,
} from "./primitive";

export type RangeSliderPart = (typeof rangeSliderPrimitive.parts)[number];
export type RangeSliderStyles = PartStyles<
  RangeSliderPart,
  RangeSliderVariant,
  RangeSliderSize,
  RangeSliderState
>;
type RangeSliderContext = StyleContext<RangeSliderVariant, RangeSliderSize, RangeSliderState>;

export type RangeSliderProps = Pick<SharedViewProps, "layout"> &
  RangeSliderOptions & {
    /** Required visible and accessible name for the range slider. */
    label: string;
    /** Localized accessible and field label for the lower bound. Defaults to `"Minimum"`. */
    minLabel?: string;
    /** Localized accessible and field label for the upper bound. Defaults to `"Maximum"`. */
    maxLabel?: string;
    /** Optional distribution buckets drawn as a live-coloured histogram behind the track. */
    histogram?: readonly number[];
    /** Height of the histogram in points/dp when `histogram` is provided. Defaults to `56`. */
    histogramHeight?: number;
    /** Render synced min/max numeric text fields in the default anatomy. Defaults to `false`. */
    showFields?: boolean;
    /**
     * Render a bubble above the active thumb during a touch drag with its formatted value.
     * The bubble is hidden from accessibility; the thumb's own accessible value carries the
     * same text while dragging.
     */
    showValueTooltip?: boolean;
    /** Prefix used by the default formatter (e.g. `"$"`, `"€"`). */
    prefix?: string;
    /** Suffix used by the default formatter (e.g. `"km"`, `"%"`). */
    suffix?: string;
    /** Custom bound formatter for readouts, fields, and VoiceOver/TalkBack descriptions. */
    formatValue?: (value: number, context: RangeFormatContext) => string;
    /** Custom parser for synced min/max text fields. */
    parseValue?: (text: string) => number | null;
    /** Track touch-target sizing (`sm` 44 pt, `md` 48 pt, `lg` 56 pt). */
    size?: RangeSliderSize;
    /** Reduce motion override for this slider (combines with `theme.reducedMotion`). */
    reducedMotion?: boolean;
    /** Per-part style overrides. */
    styles?: RangeSliderStyles;
    /** Imperative controller created with `rangeSliderPrimitive.createApi()`. */
    api?: Controller<RangeSliderActions>;
    /** Stable agent identity when rendered in recyclable rows. */
    agentId?: string;
    /** Custom part composition. */
    children?: ReactNode;
  };

type Instance = {
  context: RangeSliderContext;
  style: PartStyleResolver<RangeSliderPart>;
  label: string;
  minLabel: string;
  maxLabel: string;
  formattedMin: string;
  formattedMax: string;
  formattedRange: string;
  histogram: number[];
  histogramHeight: number;
  reducedMotion: boolean;
  stepFraction: number;
  minDistanceFraction: number;
  showValueTooltip: boolean;
  liveDrag: boolean;
  tooltipThumb: RangeThumb | null;
  tooltipFraction: number;
  tooltipText: string;
  bind(view: NativeRangeSlider | null): void;
  startDrag(thumb: RangeThumb): void;
  changePositions(low: number, high: number, thumb: RangeThumb, fromTouch: boolean): void;
  endDrag(completed: boolean): void;
  adjustByUser(thumb: RangeThumb, increment: boolean): void;
  commitField(thumb: RangeThumb, text: string): void;
};

const parts = createParts<RangeSliderPart, Instance>("RangeSlider");

const trackHeights: Record<RangeSliderSize, number> = {
  sm: 44,
  md: 48,
  lg: 56,
};

const defaults: RangeSliderStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  label: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  value: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  track: ({ tokens, size, state }) => ({
    layout: { minHeight: trackHeights[size] },
    text: { color: tokens.colors.accent },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  histogram: ({ tokens }) => ({
    text: { color: tokens.colors.accent },
    style: { background: tokens.chart.track },
  }),
  thumb: ({ tokens }) => ({
    text: { color: tokens.colors.surface },
    style: { borderColor: tokens.colors.border },
  }),
  tooltip: ({ tokens }) => ({
    layout: {
      paddingHorizontal: tokens.spacing.sm,
      paddingVertical: tokens.spacing.xxs,
      minWidth: 44,
      alignItems: "center",
    },
    style: {
      background: tokens.colors.foreground,
      cornerRadius: tokens.radius.sm,
      cornerCurve: "continuous",
    },
    text: { ...textStyle(tokens, "footnote", tokens.colors.background), fontWeight: "semibold" },
  }),
  fields: ({ tokens }) => ({
    layout: { flexDirection: "row", justifyContent: "space-between", gap: tokens.spacing.md },
  }),
  minField: () => ({
    layout: { flex: 1 },
  }),
  maxField: () => ({
    layout: { flex: 1 },
  }),
};

export function useRangeSliderPart(
  props: PartProps<RangeSliderPart>,
  defaultPart: RangeSliderPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function isRangeTuple(input: unknown): input is RangeValue {
  return (
    Array.isArray(input) &&
    input.length === 2 &&
    typeof input[0] === "number" &&
    typeof input[1] === "number" &&
    Number.isFinite(input[0]) &&
    Number.isFinite(input[1])
  );
}

function isFiniteNumber(input: unknown): input is number {
  return typeof input === "number" && Number.isFinite(input);
}

function Root(props: RangeSliderProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const native = useRef<NativeRangeSlider | null>(null);
  const bounds = getRangeSliderBounds(props);
  const { min, max, step, minDistance } = bounds;
  const span = max - min;
  const openEndedMax = props.openEndedMax ?? false;
  const openEndedMaxSuffix = props.openEndedMaxSuffix ?? "+";
  const minLabel = props.minLabel ?? "Minimum";
  const maxLabel = props.maxLabel ?? "Maximum";
  const reduced = reducedMotionFor(theme, props.reducedMotion);

  const formatBound = useCallback(
    (value: number, bound: RangeThumb) => {
      const openEnded = bound === "max" && openEndedMax && value >= max;
      if (props.formatValue) {
        return props.formatValue(value, { bound, openEnded });
      }
      return formatRangeBound(
        value,
        { bound, openEnded },
        { prefix: props.prefix, suffix: props.suffix, openEndedMaxSuffix },
      );
    },
    [props.formatValue, props.prefix, props.suffix, openEndedMax, openEndedMaxSuffix, max],
  );

  const writeValues = useCallback(
    (view: NativeRangeSlider | null, value: RangeValue) => {
      if (!view) return;
      const lowNorm = span > 0 ? (value[0] - min) / span : 0;
      const highNorm = span > 0 ? (value[1] - min) / span : 1;
      view.setValues(lowNorm, highNorm, formatBound(value[0], "min"), formatBound(value[1], "max"));
    },
    [min, span, formatBound],
  );

  // Native writes use the displayed tuple: the transient drag tuple while a drag is active.
  // Writing the committed value instead would pull the thumb back to the pre-drag tuple at
  // release in commit mode, or mid-drag when a controlled owner lags behind. Until the host
  // reports where the finger is (with `liveDrag` off it reports only on release), every render
  // skips the write and leaves the thumbs to the native gesture.
  const { model, localValue } = useNativeValue(props, createRangeSliderModel, () => {
    const next = model.nativeValue();
    if (next) writeValues(native.current, next);
  });
  const dragValue = useValueSnapshot(model.dragSnapshot);

  const bind = useCallback(
    (view: NativeRangeSlider | null) => {
      native.current = view;
      const next = model.nativeValue();
      if (next) writeValues(view, next);
    },
    [model, writeValues],
  );

  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const startDrag = useStableCallback((thumb: RangeThumb) => model.startDrag(thumb));
  const changePositions = useStableCallback(
    (low: number, high: number, thumb: RangeThumb, _fromTouch: boolean) => {
      model.changePositions(low, high, thumb);
    },
  );
  const endDrag = useStableCallback((completed: boolean) => model.endDrag(completed));
  const adjustByUser = useStableCallback((thumb: RangeThumb, increment: boolean) => {
    model.adjust(thumb, increment ? 1 : -1, "user");
  });
  const commitField = useStableCallback((thumb: RangeThumb, text: string) => {
    const parser = props.parseValue ?? parseRangeInput;
    const parsed = parser(text);
    if (parsed === null || !Number.isFinite(parsed)) return;
    model.setThumb(thumb, parsed, "user");
  });

  const variant: RangeSliderVariant =
    props.variant ?? (step === undefined ? "continuous" : "stepped");
  const size: RangeSliderSize = props.size ?? "md";
  const committed = clampRangeValue(props.value ?? localValue, bounds);
  // The readout, fields and tooltip follow the finger; callbacks follow `updateOn`.
  const value = dragValue ? clampRangeValue(dragValue, bounds) : committed;
  const isMaxOpenEnded = openEndedMax && value[1] >= max;
  const state: RangeSliderState = {
    ...bounds,
    value,
    disabled: props.disabled ?? false,
    openEndedMax,
    isMaxOpenEnded,
    activeThumb: model.activeThumb(),
  };

  const formattedMin = formatBound(value[0], "min");
  const formattedMax = formatBound(value[1], "max");
  const formattedRange = `${formattedMin} – ${formattedMax}`;

  const showValueTooltip = props.showValueTooltip ?? false;
  // Native hosts report mid-drag tuples only when something consumes them.
  const liveDrag = showValueTooltip || props.updateOn === "live";
  const tooltipThumb = dragValue ? state.activeThumb : null;
  const tooltipOffset =
    tooltipThumb === null ? 0 : (tooltipThumb === "min" ? value[0] : value[1]) - min;
  const tooltipNormalized = span > 0 ? Math.max(0, Math.min(1, tooltipOffset / span)) : 0;
  const tooltipText =
    tooltipThumb === "min" ? formattedMin : tooltipThumb === "max" ? formattedMax : "";
  const normalizedHistogram = useMemo(
    () => normalizeHistogram(props.histogram),
    [props.histogram],
  );
  const histogramHeight =
    normalizedHistogram.length > 0 ? (props.histogramHeight ?? 56) : 0;
  const stepFraction = step !== undefined && span > 0 ? step / span : 0;
  const minDistanceFraction = span > 0 ? minDistance / span : 0;

  const agentActions = useMemo(
    () => ({
      setRange: action(isRangeTuple, (input, source) => model.setRange(input, source).settled),
      setMin: action(isFiniteNumber, (input, source) => model.setThumb("min", input, source).settled),
      setMax: action(isFiniteNumber, (input, source) => model.setThumb("max", input, source).settled),
      incrementMin: action(noArgs, (_, source) => model.adjust("min", 1, source).settled),
      decrementMin: action(noArgs, (_, source) => model.adjust("min", -1, source).settled),
      incrementMax: action(noArgs, (_, source) => model.adjust("max", 1, source).settled),
      decrementMax: action(noArgs, (_, source) => model.adjust("max", -1, source).settled),
      reset: action(noArgs, (_, source) => model.reset(source).settled),
    }),
    [model],
  );

  useAgentControl(props.agentId, {
    component: "RangeSlider",
    role: "slider",
    name: props.label,
    value: `${committed[0]}..${committed[1]}`,
    text: `${formatBound(committed[0], "min")} – ${formatBound(committed[1], "max")}`,
    range: { min, max, step },
    state: { disabled: state.disabled },
    actions: agentActions,
  });

  const { context, style } = usePartStyles<
    RangeSliderPart,
    RangeSliderVariant,
    RangeSliderSize,
    RangeSliderState
  >(tokens, variant, size, state, defaults, props.styles, "rangeSlider");

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      minLabel,
      maxLabel,
      formattedMin,
      formattedMax,
      formattedRange,
      histogram: normalizedHistogram,
      histogramHeight,
      reducedMotion: reduced,
      stepFraction,
      minDistanceFraction,
      showValueTooltip,
      liveDrag,
      tooltipThumb,
      tooltipFraction: tooltipNormalized,
      tooltipText,
      bind,
      startDrag,
      changePositions,
      endDrag,
      adjustByUser,
      commitField,
    }),
    [
      context,
      style,
      props.label,
      minLabel,
      maxLabel,
      formattedMin,
      formattedMax,
      formattedRange,
      normalizedHistogram,
      histogramHeight,
      reduced,
      stepFraction,
      minDistanceFraction,
      showValueTooltip,
      liveDrag,
      tooltipThumb,
      tooltipNormalized,
      tooltipText,
      bind,
      startDrag,
      changePositions,
      endDrag,
      adjustByUser,
      commitField,
    ],
  );

  const root = style("root");
  const rootLayout = useMemo(
    () => ({ ...root.layout, ...props.layout }),
    [root.layout, props.layout],
  );

  return (
    <parts.Provider instance={instance}>
      <View layout={rootLayout} style={root.style}>
        {props.children ?? (
          <>
            <View
              layout={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Label />
              <Value />
            </View>
            <Track />
            {props.showFields ? <Fields /> : null}
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Track = memo(function Track({
  children,
  ...props
}: PartProps<RangeSliderPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "track");
  const track = instance.style(part);

  let thumbPart: RangeSliderPart = "thumb";
  let histogramPart: RangeSliderPart = "histogram";
  let tooltipPart: RangeSliderPart = "tooltip";
  const childList = Array.isArray(children) ? children : [children];
  for (const child of childList) {
    if (isValidElement<PartProps<RangeSliderPart>>(child)) {
      if (child.type === Thumb && child.props.part) thumbPart = child.props.part;
      if (child.type === Histogram && child.props.part) histogramPart = child.props.part;
      if (child.type === Tooltip && child.props.part) tooltipPart = child.props.part;
    }
  }

  const thumb = instance.style(thumbPart);
  const histogramStyle = instance.style(histogramPart);
  const { tokens, state } = instance.context;

  const trackHeight = typeof track.layout?.minHeight === "number" ? track.layout.minHeight : 48;
  const totalHeight =
    trackHeight + (instance.histogramHeight > 0 ? instance.histogramHeight + 4 : 0);
  // Native hosts center the track in the touch row, or put it below the histogram.
  const trackCenter =
    instance.histogramHeight > 0 ? instance.histogramHeight + 18 : trackHeight / 2;

  const hostLayout = useMemo(
    () => ({ ...track.layout, minHeight: totalHeight }),
    [track.layout, totalHeight],
  );

  const host = (
    <RangeSliderHost
      ref={instance.bind}
      label={instance.label}
      minLabel={instance.minLabel}
      maxLabel={instance.maxLabel}
      disabled={state.disabled}
      liveDrag={instance.liveDrag}
      reducedMotion={instance.reducedMotion}
      stepFraction={instance.stepFraction}
      minDistanceFraction={instance.minDistanceFraction}
      activeColor={track.text?.color ?? tokens.colors.accent}
      inactiveColor={tokens.colors.default}
      thumbColor={thumb.text?.color ?? tokens.colors.surface}
      thumbBorderColor={
        typeof thumb.style?.borderColor === "string"
          ? thumb.style.borderColor
          : tokens.colors.border
      }
      histogramActiveColor={histogramStyle.text?.color ?? tokens.colors.accent}
      histogramInactiveColor={
        typeof histogramStyle.style?.background === "string"
          ? histogramStyle.style.background
          : tokens.chart.track
      }
      histogram={instance.histogram}
      histogramHeight={instance.histogramHeight}
      onStart={instance.startDrag}
      onChange={instance.changePositions}
      onEnd={instance.endDrag}
      onAdjust={instance.adjustByUser}
      layout={hostLayout}
      style={track.style}
    />
  );
  if (!instance.showValueTooltip) return host;
  // `showValueTooltip` is a prop, so this shape never changes during a drag. The host stays
  // the first child and keeps its native view (and the gesture) while the bubble mounts.
  return (
    <View>
      {host}
      <ValueTooltip part={tooltipPart} trackCenter={trackCenter} />
    </View>
  );
});

const tooltipHeight = 32;
// Half the 28 pt thumb plus a small gap, so the bubble sits just above the thumb.
const tooltipGap = 22;

const ValueTooltip = memo(function ValueTooltip({
  trackCenter,
  ...props
}: PartProps<RangeSliderPart> & { trackCenter: number }) {
  const { instance, part } = parts.usePart(props, "tooltip");
  const tooltip = instance.style(part);
  if (instance.tooltipThumb === null) return null;
  const fraction = instance.tooltipFraction;
  const safeLeft = Math.max(0.0001, Math.min(1, fraction));
  const safeRight = Math.max(0.0001, Math.min(1, 1 - fraction));
  return (
    <Semantics
      accessibilityHidden
      layout={{
        position: "absolute",
        top: trackCenter - tooltipGap - tooltipHeight,
        left: 0,
        right: 0,
        height: tooltipHeight,
        flexDirection: "row",
        alignItems: "flex-end",
      }}
    >
      <View layout={{ flex: safeLeft }} />
      <View layout={tooltip.layout} style={tooltip.style}>
        <Text {...tooltip.text}>{instance.tooltipText}</Text>
      </View>
      <View layout={{ flex: safeRight }} />
    </Semantics>
  );
});

/** Style slot controlling histogram active/inactive colors when nested in `RangeSlider.Track`. */
function Histogram(_props: PartProps<RangeSliderPart>) {
  return null;
}

/** Style slot controlling thumb surface and border colors when nested in `RangeSlider.Track`. */
function Thumb(_props: PartProps<RangeSliderPart>) {
  return null;
}

/** Style slot for the `showValueTooltip` bubble when nested in `RangeSlider.Track`. */
function Tooltip(_props: PartProps<RangeSliderPart>) {
  return null;
}

type TextProps = PartProps<RangeSliderPart> & { children?: string };

const RangeText = memo(function RangeText({
  name,
  children,
  ...props
}: TextProps & { name: "label" | "value" }) {
  const { instance, part } = parts.usePart(props, name);
  const content = children ?? (name === "label" ? instance.label : instance.formattedRange);
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

function Label(props: TextProps) {
  return <RangeText {...props} name="label" />;
}

function Value(props: TextProps) {
  return <RangeText {...props} name="value" />;
}

type BoundFieldProps = PartProps<RangeSliderPart> & {
  /** Override the field caption and accessible name. */
  label?: string;
};

const BoundField = memo(function BoundField({
  bound,
  label,
  ...props
}: BoundFieldProps & { bound: RangeThumb }) {
  const defaultPart: RangeSliderPart = bound === "min" ? "minField" : "maxField";
  const { instance, part } = parts.usePart(props, defaultPart);
  const { tokens, state } = instance.context;
  const resolved = instance.style(part);
  const fieldLabel = label ?? (bound === "min" ? instance.minLabel : instance.maxLabel);
  const formatted = bound === "min" ? instance.formattedMin : instance.formattedMax;
  const rawNumber = bound === "min" ? String(state.value[0]) : String(state.value[1]);

  const editorRef = useRef<NativeTextEditor | null>(null);
  const draftRef = useRef(formatted);
  const committedOnSubmit = useRef(false);
  const [focused, setFocused] = useState(false);

  const displayed = focused ? draftRef.current : formatted;

  useLayoutEffect(() => {
    if (!focused) {
      draftRef.current = formatted;
      editorRef.current?.setValue(formatted);
    }
  }, [focused, formatted]);

  const bindEditor = useCallback(
    (view: NativeTextEditor | null) => {
      editorRef.current = view;
      view?.setValue(displayed);
    },
    [displayed],
  );

  const handleEdit = useCallback((next: string) => {
    draftRef.current = next;
  }, []);

  const handleFocusChange = useCallback(
    (nextFocused: boolean) => {
      setFocused(nextFocused);
      if (nextFocused) {
        committedOnSubmit.current = false;
        draftRef.current = rawNumber;
        editorRef.current?.setValue(rawNumber);
      } else if (!committedOnSubmit.current) {
        instance.commitField(bound, draftRef.current);
      }
    },
    [bound, instance, rawNumber],
  );

  const handleSubmit = useCallback(() => {
    committedOnSubmit.current = true;
    instance.commitField(bound, draftRef.current);
    editorRef.current?.blur();
  }, [bound, instance]);

  const chromeAppearance = useMemo(
    () =>
      fieldRow({
        tokens,
        variant: "outline",
        size: "sm",
        state: { disabled: state.disabled, invalid: false, focused },
      }),
    [tokens, state.disabled, focused],
  );
  const editorText = useMemo(
    () => textStyle(tokens, "subheadline", tokens.colors.fieldForeground),
    [tokens],
  );

  return (
    <View layout={{ gap: tokens.spacing.xs, ...resolved.layout }} style={resolved.style}>
      <Semantics accessibilityHidden>
        <Text
          {...textStyle(tokens, "caption1", tokens.colors.muted)}
          style={{ opacity: state.disabled ? tokens.opacity.disabled : 1 }}
        >
          {fieldLabel}
        </Text>
      </Semantics>
      <FieldChrome appearance={chromeAppearance} size="sm" disabled={state.disabled}>
        <TextEditor
          ref={bindEditor}
          label={`${instance.label}, ${fieldLabel}`}
          disabled={state.disabled}
          keyboard="decimal"
          returnKey="done"
          autocorrect={false}
          autocapitalize="none"
          layout={{ flex: 1, alignSelf: "stretch", paddingHorizontal: tokens.spacing.md }}
          textColor={editorText.color}
          placeholderColor={tokens.colors.fieldPlaceholder}
          fontSize={hostFontSize(editorText)}
          onEdit={handleEdit}
          onSubmit={handleSubmit}
          onFocusChange={handleFocusChange}
        />
      </FieldChrome>
    </View>
  );
});

function MinField(props: BoundFieldProps) {
  return <BoundField {...props} bound="min" />;
}

function MaxField(props: BoundFieldProps) {
  return <BoundField {...props} bound="max" />;
}

const Fields = memo(function Fields({
  children,
  ...props
}: PartProps<RangeSliderPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "fields");
  const { layout, style } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      {children ?? (
        <>
          <MinField />
          <MaxField />
        </>
      )}
    </View>
  );
});

export const RangeSlider = {
  Root,
  Label,
  Value,
  Track,
  Histogram,
  Thumb,
  Tooltip,
  Fields,
  MinField,
  MaxField,
};
