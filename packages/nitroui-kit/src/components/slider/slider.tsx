import {
  isValidElement,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { Semantics } from "../../native/semantics";
import type { NativeSlider } from "../../native/selection/NativeSlider.nitro";
import { SliderHost } from "../../native/selection/slider-host";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import {
  clampSliderValue,
  createSliderModel,
  getSliderRange,
  sliderPrimitive,
  type SliderActions,
  type SliderOptions,
  type SliderState,
} from "./primitive";

export type SliderPart = (typeof sliderPrimitive.parts)[number];
export type SliderVariant = NonNullable<SliderOptions["variant"]>;
export type SliderSize = "sm" | "md" | "lg";
type SliderStyles = PartStyles<SliderPart, SliderVariant, SliderSize, SliderState>;
type SliderContext = StyleContext<SliderVariant, SliderSize, SliderState>;

export type SliderProps = Pick<SharedViewProps, "layout"> &
  SliderOptions & {
    label: string;
    size?: SliderSize;
    styles?: SliderStyles;
    api?: Controller<SliderActions>;
    agentId?: string;
    formatValue?(value: number): string;
    children?: ReactNode;
  };

type Instance = {
  context: SliderContext;
  style: PartStyleResolver<SliderPart>;
  label: string;
  formatted: string;
  bind(view: NativeSlider | null): void;
  startDrag(): void;
  changePosition(position: number, fromTouch: boolean): void;
  endDrag(completed: boolean): void;
  adjustByUser(increment: boolean): void;
};

const parts = createParts<SliderPart, Instance>("Slider");

const trackHeights: Record<SliderSize, number> = {
  sm: 44,
  md: 48,
  lg: 56,
};

const defaults: SliderStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  track: ({ tokens, size, state }) => ({
    layout: { minHeight: trackHeights[size] },
    text: { color: tokens.colors.accent },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  label: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  value: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
};

export function useSliderPart(props: PartProps<SliderPart>, defaultPart: SliderPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: SliderProps) {
  const { tokens } = useTheme();
  const native = useRef<NativeSlider | null>(null);
  const range = getSliderRange(props);
  const formatValue = props.formatValue ?? String;
  const { min, max } = range;
  const writeValue = useCallback(
    (view: NativeSlider | null, value: number) => {
      view?.setValue((value - min) / (max - min), formatValue(value));
    },
    [min, max, formatValue],
  );
  const { model, localValue } = useNativeValue(props, createSliderModel, (value) => {
    writeValue(native.current, value);
  });
  const bind = useCallback(
    (view: NativeSlider | null) => {
      native.current = view;
      writeValue(view, model.get());
    },
    [model, writeValue],
  );
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const startDrag = useStableCallback(() => model.startDrag());
  const changePosition = useStableCallback((position: number, fromTouch: boolean) => {
    const previous = model.get();
    const result = model.changePosition(position);
    if (
      fromTouch &&
      range.step !== undefined &&
      (result?.status === "accepted" || result?.status === "requested") &&
      result.next !== previous
    ) {
      selectionChanged();
    }
  });
  const endDrag = useStableCallback((completed: boolean) => model.endDrag(completed));
  const adjustByUser = useStableCallback((increment: boolean) => {
    model.adjust(increment ? 1 : -1, "user");
  });

  const variant = props.variant ?? (range.step === undefined ? "continuous" : "stepped");
  const size = props.size ?? "md";
  const value = clampSliderValue(props.value ?? localValue, range);
  const state: SliderState = { ...range, value, disabled: props.disabled ?? false };
  const formatted = formatValue(value);

  const agentActions = useMemo(
    () => ({
      setValue: action(
        (input): input is number => typeof input === "number" && Number.isFinite(input),
        (input, source) => model.set(input, source).settled,
      ),
      increment: action(noArgs, (_, source) => model.adjust(1, source).settled),
      decrement: action(noArgs, (_, source) => model.adjust(-1, source).settled),
    }),
    [model],
  );

  useAgentControl(props.agentId, {
    component: "Slider",
    role: "slider",
    name: props.label,
    value,
    range,
    state: { disabled: state.disabled },
    actions: agentActions,
  });

  const { context, style } = usePartStyles<SliderPart, SliderVariant, SliderSize, SliderState>(
    tokens,
    variant,
    size,
    state,
    defaults,
    props.styles, "slider",
  );

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      formatted,
      bind,
      startDrag,
      changePosition,
      endDrag,
      adjustByUser,
    }),
    [
      context,
      style,
      props.label,
      formatted,
      bind,
      startDrag,
      changePosition,
      endDrag,
      adjustByUser,
    ],
  );
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children ?? (
          <>
            <View layout={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Label />
              <Value />
            </View>
            <Track />
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Track = memo(function Track({
  children,
  ...props
}: PartProps<SliderPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "track");
  const track = instance.style(part);
  const thumbPart =
    isValidElement<PartProps<SliderPart>>(children) && children.type === Thumb
      ? children.props.part
      : undefined;
  const thumb = instance.style(thumbPart ?? "thumb");
  const { tokens, state } = instance.context;

  return (
    <SliderHost
      ref={instance.bind}
      label={instance.label}
      disabled={state.disabled}
      layout={track.layout}
      style={track.style}
      activeColor={track.text?.color ?? tokens.colors.accent}
      inactiveColor={tokens.colors.default}
      thumbColor={thumb.text?.color}
      onStart={instance.startDrag}
      onChange={instance.changePosition}
      onEnd={instance.endDrag}
      onAdjust={instance.adjustByUser}
    />
  );
});

function Thumb(_props: PartProps<SliderPart>) {
  return null;
}

type TextProps = PartProps<SliderPart> & { children?: string };

const SliderText = memo(function SliderText({
  name,
  children,
  ...props
}: TextProps & { name: "label" | "value" }) {
  const { instance, part } = parts.usePart(props, name);
  const content = children ?? (name === "label" ? instance.label : instance.formatted);
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

function Label(props: TextProps) {
  return <SliderText {...props} name="label" />;
}
function Value(props: TextProps) {
  return <SliderText {...props} name="value" />;
}

export const Slider = { Root, Label, Track, Thumb, Value };
