import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  processColor,
  Text,
  useSafeAreaInsets,
  View,
  ViewControllerContext,
  type SharedViewProps,
  type ViewRef,
} from "nitro-ui-renderer";
import type { View as NativeViewSpec } from "nitro-ui-renderer/hybrids";
import { action, AgentPresentation, noArgs, useAgentControl, type AgentControl } from "../../agent";
import { useStableCallback, type ActionSource, type ActionStatus, type ChangeStatus, type Controller } from "../../core";
import { useSettleChange } from "../../core/use-settle-change";
import { useValueSnapshot } from "../../core/value-store";
import { impact } from "../../native/actions/haptics";
import { MediaViewerHost } from "../../native/media/media-viewer-host";
import type { NativeMediaViewer, ViewerDismissReason } from "../../native/media/NativeMediaViewer.nitro";
import type { NativeZoomView } from "../../native/media/NativeZoomView.nitro";
import { ZoomViewHost } from "../../native/media/zoom-view-host";
import { announce, Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { motionCurve, motionDuration, useTheme, type ResolvedThemeTokens } from "../../theme";
import { Button } from "../button";
import { Carousel, type CarouselChangeDetails, type CarouselStyles } from "../carousel";
import { isCarouselIndex } from "../carousel/primitive";
import { CarouselAgentContext } from "../carousel/use-carousel";
import { CloseButton } from "../close-button";
import { IconButton } from "../icon-button";
import { Progress } from "../progress";
import { createImageStore, createReasonValue, type ImageStore } from "./model";
import {
  defaultCounterLabel,
  defaultZoomLabel,
  type ImageLoadStatus,
  type ImageViewerActions,
  type ImageViewerIndexDetails,
  type ImageViewerIndexReason,
  type ImageViewerItem,
  type ImageViewerOpenDetails,
  type ImageViewerOpenReason,
  type ImageViewerState,
} from "./primitive";
import {
  imageViewerStyles,
  type ImageViewerPart,
  type ImageViewerSize,
  type ImageViewerStyles,
  type ImageViewerVariant,
} from "./styles";

/** Localized names for the viewer's controls and states. */
export type ImageViewerLabels = {
  close: string;
  /** Required with `onShare`. */
  share?: string;
  /** Required with `onSave`. */
  save?: string;
  /** Shown when an image fails to load. */
  error: string;
  retry: string;
  /** Names of the zoom actions VoiceOver and TalkBack offer on an image. */
  zoomIn: string;
  zoomOut: string;
};

export type ImageViewerProps = {
  /** The viewer's spoken and agent name, e.g. "Trip photos". */
  label: string;
  images: readonly ImageViewerItem[];
  labels: ImageViewerLabels;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: ImageViewerOpenDetails) => void;
  index?: number;
  defaultIndex?: number;
  onIndexChange?: (index: number, details: ImageViewerIndexDetails) => void;
  /** Share the current image through the app, e.g. with the system share sheet. */
  onShare?: (item: ImageViewerItem, index: number) => void;
  /** Save the current image through the app. */
  onSave?: (item: ImageViewerItem, index: number) => void;
  /** The counter text, 1-based. Defaults to "2 / 5". */
  counterLabel?: (position: number, count: number) => string;
  /** What VoiceOver and TalkBack announce after a zoom. Defaults to "250%". */
  zoomLabel?: (scale: number) => string;
  /** Largest zoom relative to the fitted image. Defaults to 4. */
  maxZoom?: number;
  /** Zoom a double tap goes to. Defaults to 2.5. */
  doubleTapZoom?: number;
  disabled?: boolean;
  api?: Controller<ImageViewerActions>;
  agentId?: string;
  styles?: ImageViewerStyles;
  /** The thumbnails: `ImageViewer.Trigger`s inside any layout. */
  children?: ReactNode;
};

type Instance = {
  tokens: ResolvedThemeTokens;
  style: PartStyleResolver<ImageViewerPart>;
  styles?: ImageViewerStyles;
  disabled: boolean;
  count: number;
  openAt(index: number, source: ActionSource, reason: ImageViewerOpenReason): ChangeStatus;
  /** Thumbnail views by image index: where the image flies from and back to. */
  sources: Map<number, NativeViewSpec>;
};

const parts = createParts<ImageViewerPart, Instance>("ImageViewer");

/** Resolve a part's style inside `ImageViewer.Root`, for custom children that opt in with `part`. */
export function useImageViewerPart(props: PartProps<ImageViewerPart>, defaultPart: ImageViewerPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function clampIndex(index: number, count: number) {
  return count <= 0 ? 0 : Math.min(Math.max(Math.trunc(index), 0), count - 1);
}

/**
 * A full-screen image viewer opened from thumbnails. The image grows out of its thumbnail and
 * returns to it; pinch and double tap zoom, a horizontal swipe pages, a swipe down dismisses with
 * the scrim fading by the distance. Every gesture runs natively.
 */
function Root(props: ImageViewerProps) {
  const { label, images, labels, children, styles } = props;
  const { tokens } = useTheme();
  const count = images.length;
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [openModel] = useState(() =>
    createReasonValue<boolean, ImageViewerOpenReason>(
      () => ({
        value: latest.current.open,
        defaultValue: latest.current.defaultOpen,
        disabled: latest.current.disabled && latest.current.open !== true,
        onValueChange: latest.current.onOpenChange,
      }),
      false,
    ),
  );
  const [indexModel] = useState(() =>
    createReasonValue<number, ImageViewerIndexReason>(
      () => ({
        value: latest.current.index,
        defaultValue: latest.current.defaultIndex,
        onValueChange: latest.current.onIndexChange,
      }),
      0,
    ),
  );
  const localOpen = useValueSnapshot(openModel.snapshot);
  const localIndex = useValueSnapshot(indexModel.snapshot);
  const open = (props.open ?? localOpen) && count > 0;
  const index = clampIndex(props.index ?? localIndex, count);
  const disabled = props.disabled ?? false;
  const settle = useSettleChange();
  const sources = useRef(new Map<number, NativeViewSpec>()).current;

  const controller = useMemo<ImageViewerActions>(() => {
    const select = (target: number, source: ActionSource, reason: ImageViewerIndexReason): ChangeStatus => {
      if (!Number.isInteger(target) || target < 0 || target >= latest.current.images.length) return "unavailable";
      return indexModel.change(target, source, reason);
    };
    const run = (handler: ((item: ImageViewerItem, index: number) => void) | undefined): ActionStatus => {
      const current = latest.current;
      const at = clampIndex(indexModel.get(), current.images.length);
      const item = current.images[at];
      if (!handler || !item || !openModel.get()) return "unavailable";
      handler(item, at);
      return "accepted";
    };
    return {
      open: (target, source = "api") => {
        if (latest.current.images.length === 0) return "unavailable";
        if (target !== undefined) {
          const status = select(target, source, "command");
          if (status === "refused" || status === "unavailable") return status;
        }
        return openModel.change(true, source, "command");
      },
      close: (source = "api") => openModel.change(false, source, "command"),
      select: (target, source = "api") => select(target, source, "command"),
      next: (source = "api") => select(indexModel.get() + 1, source, "command"),
      previous: (source = "api") => select(indexModel.get() - 1, source, "command"),
      share: () => run(latest.current.onShare),
      save: () => run(latest.current.onSave),
    };
  }, [indexModel, openModel]);
  useLayoutEffect(() => props.api?.attach(controller), [props.api, controller]);

  const openAt = useStableCallback((target: number, source: ActionSource, reason: ImageViewerOpenReason) => {
    if (disabled) return "disabled" as const;
    const indexStatus = indexModel.change(clampIndex(target, count), source, "trigger");
    if (indexStatus === "refused") return indexStatus;
    return openModel.change(true, source, reason);
  });

  const agentActions = useMemo(
    () => ({
      open: action(
        (input: unknown): input is number | undefined => input === undefined || isCarouselIndex(input),
        (target, source) => settle(controller.open(target, source), true, openModel.get),
      ),
      close: action(noArgs, (_, source) => settle(controller.close(source), false, openModel.get)),
      select: action(isCarouselIndex, (target, source) => settle(controller.select(target, source), target, indexModel.get)),
      next: action(noArgs, (_, source) => {
        const target = indexModel.get() + 1;
        return settle(controller.select(target, source), target, indexModel.get);
      }),
      previous: action(noArgs, (_, source) => {
        const target = indexModel.get() - 1;
        return settle(controller.select(target, source), target, indexModel.get);
      }),
      share: action(noArgs, (_, source) => controller.share(source)),
      save: action(noArgs, (_, source) => controller.save(source)),
    }),
    [controller, settle, openModel, indexModel],
  );
  const agent = useMemo<AgentEntry>(
    () => ({
      agentId: props.agentId,
      read: () => ({
        label: latest.current.label,
        open: openModel.get(),
        index: clampIndex(indexModel.get(), latest.current.images.length),
        disabled: latest.current.disabled ?? false,
        images: latest.current.images,
      }),
      actions: agentActions,
    }),
    [props.agentId, openModel, indexModel, agentActions],
  );

  const { style } = usePartStyles(
    tokens,
    "default" as ImageViewerVariant,
    "md" as ImageViewerSize,
    { open, index, count, chrome: true, status: "idle" } satisfies ImageViewerState,
    imageViewerStyles,
    styles,
    "imageViewer",
  );
  const instance = useMemo<Instance>(
    () => ({ tokens, style, styles, disabled, count, openAt, sources }),
    [tokens, style, styles, disabled, count, openAt, sources],
  );

  // Outstanding loads still count against this viewer's budget if it closes and reopens.
  const [store] = useState(() => createImageStore());
  // The presentation stays mounted through its exit, until the native side reports it is gone.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  return (
    <parts.Provider instance={instance}>
      <ViewerAgent entry={agent} disabled={disabled} />
      {children}
      {mounted ? (
        <Presentation
          agent={agent}
          open={open}
          index={index}
          images={images}
          label={label}
          labels={labels}
          store={store}
          openModel={openModel}
          indexModel={indexModel}
          settle={settle}
          onDismissed={() => setMounted(false)}
        />
      ) : null}
    </parts.Provider>
  );
}

type AgentEntry = {
  agentId?: string;
  read(): { label: string; open: boolean; index: number; disabled: boolean; images: readonly ImageViewerItem[] };
  actions: NonNullable<AgentControl["actions"]>;
};

/**
 * The viewer's agent control. It registers where the viewer is closed and again inside the open
 * presentation, which suspends the screen behind it, so an agent can page and close from there.
 */
function ViewerAgent({ entry, disabled }: { entry: AgentEntry; disabled: boolean }) {
  useAgentControl(entry.agentId, {
    component: "ImageViewer",
    role: "group",
    get name() {
      return entry.read().label;
    },
    get value() {
      const current = entry.read();
      return current.open ? current.index : null;
    },
    get state() {
      const current = entry.read();
      return { disabled: current.disabled, selected: current.open };
    },
    get options() {
      return entry.read().images.map((item, position) => ({ key: String(position), name: item.alt }));
    },
    actions: disabled ? undefined : entry.actions,
  });
  return null;
}

type PresentationProps = {
  agent: AgentEntry;
  open: boolean;
  index: number;
  images: readonly ImageViewerItem[];
  label: string;
  labels: ImageViewerLabels;
  store: ImageStore;
  openModel: ReturnType<typeof createReasonValue<boolean, ImageViewerOpenReason>>;
  indexModel: ReturnType<typeof createReasonValue<number, ImageViewerIndexReason>>;
  settle: ReturnType<typeof useSettleChange>;
  onDismissed(): void;
};

const fill = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 } as const;

function useWindowSize() {
  const controller = useContext(ViewControllerContext);
  const [size, setSize] = useState(() => {
    const frame = controller?.view.getFrame();
    return { width: frame?.width ?? 0, height: frame?.height ?? 0 };
  });
  useEffect(() => {
    if (!controller) return;
    const subscription = controller.addOnSizeChangedListener((next) => setSize({ width: next.width, height: next.height }));
    return () => subscription.remove();
  }, [controller]);
  return size;
}

function Presentation({ agent, open, index, images, label, labels, store, openModel, indexModel, settle, onDismissed }: PresentationProps) {
  const { instance } = parts.usePart({}, "content");
  const theme = useTheme();
  const { tokens, reducedMotion } = theme;
  const size = useWindowSize();
  const insets = useSafeAreaInsets();
  const host = useRef<NativeMediaViewer | null>(null);
  useLayoutEffect(() => () => store.dispose(), [store]);
  const [chrome, setChrome] = useState(true);
  const props = useRef({ labels, images });
  useLayoutEffect(() => {
    props.current = { labels, images };
  });

  // Present when opened, close when the owner closes; both reverse a running transition.
  useLayoutEffect(() => {
    if (open) host.current?.present();
    else host.current?.dismiss();
  }, [open]);

  const onDismissRequest = useStableCallback((reason: ViewerDismissReason) => {
    const status = openModel.change(false, "user", reason);
    if (status === "accepted") return;
    if (status === "requested") {
      void settle(status, false, openModel.get).then((result) => {
        if (result !== "accepted") host.current?.present();
      });
      return;
    }
    host.current?.present();
  });
  const dismissed = useStableCallback(() => {
    setChrome(true);
    onDismissed();
  });
  const close = useStableCallback((details: { source: ActionSource }) => {
    openModel.change(false, details.source, "close-button");
  });

  const current = images[index];
  // Mirror the current page's load state to the native viewer so the entrance can keep the
  // thumbnail snapshot up while loading and reveal the stage on load or on a real error (rather
  // than giving up after a fixed timeout and exposing the loading copy).
  useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const currentImageStatus = current ? store.get(current).status : "";
  const contentStyle = instance.style("content");
  const scrim = processColor(String(contentStyle.style?.background ?? tokens.colors.background));
  const layout = useMemo(
    () => ({ position: "absolute", left: 0, top: 0, width: size.width, height: size.height }) as const,
    [size.width, size.height],
  );
  const onIndexChange = useStableCallback((next: number, details: CarouselChangeDetails) => {
    const reason: ImageViewerIndexReason = details.reason === "accessibility" ? "accessibility" : "swipe";
    const status = indexModel.change(next, details.source, reason);
    if (status === "refused") details.preventDefault();
  });
  const toggleChrome = useStableCallback(() => setChrome((shown) => !shown));

  useLayoutEffect(() => {
    const window = [images[index], images[index - 1], images[index + 1]].filter((item) => item !== undefined);
    store.setWindow(window);
  }, [images, index, store]);

  const pageStyles = useMemo<CarouselStyles>(() => ({ item: () => instance.style("page") }), [instance]);
  const renderPage = useStableCallback((item: ImageViewerItem, info: { index: number; selected: boolean }) => (
    <Page item={item} selected={info.selected} store={store} labels={props.current.labels} onSingleTap={toggleChrome} />
  ));

  return (
    <MediaViewerHost
      ref={host}
      layout={layout}
      sourceView={instance.sources.get(index)}
      scrimColor={scrim}
      dark={theme.scheme === "dark"}
      reducedMotion={reducedMotion}
      springDuration={tokens.motion.spring.smooth.duration}
      springDamping={tokens.motion.spring.smooth.dampingRatio}
      accessibilityText={label}
      currentImageStatus={currentImageStatus}
      onDismissRequest={onDismissRequest}
      onDismissed={dismissed}
    >
      <AgentPresentation active={open}>
        <ViewerAgent entry={agent} disabled={false} />
        <View layout={fill}>
          <CarouselAgentContext.Provider value={false}>
            <Carousel.Root
              label={label}
              items={images}
              getKey={(item) => item.key}
              renderItem={renderPage}
              itemLabel={(item) => item.alt}
              value={index}
              onValueChange={onIndexChange}
              gap={tokens.spacing.lg}
              height={size.height}
              windowSize={1}
              accessibilityMode="items"
              styles={pageStyles}
              layout={fill}
            >
              <Carousel.Viewport />
            </Carousel.Root>
          </CarouselAgentContext.Provider>
        </View>
        <TopBar
          shown={chrome}
          top={insets.top}
          position={index + 1}
          count={images.length}
          labels={labels}
          current={current}
          index={index}
          onClose={close}
        />
        {current?.caption ? <CaptionBar shown={chrome} bottom={insets.bottom} caption={current.caption} /> : null}
      </AgentPresentation>
    </MediaViewerHost>
  );
}

/** Fades a chrome bar in and out with a native animation when the person taps the image. */
function useChromeFade(shown: boolean) {
  const theme = useTheme();
  const ref = useRef<ViewRef>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const target = shown ? 1 : 0;
    if (first.current) {
      first.current = false;
      view.opacity = target;
      return;
    }
    const easing = shown ? theme.tokens.motion.easing.enter : theme.tokens.motion.easing.exit;
    const duration = motionDuration(theme, shown ? "enter" : "exit");
    if (duration === 0) {
      view.opacity = target;
      return;
    }
    const animator = view.animate(duration, motionCurve(easing), () => {
      view.opacity = target;
    });
    animator.startAnimation();
    return () => animator.stopAnimation(false);
  }, [shown, theme]);
  return ref;
}

function TopBar({
  shown,
  top,
  position,
  count,
  labels,
  current,
  index,
  onClose,
}: {
  shown: boolean;
  top: number;
  position: number;
  count: number;
  labels: ImageViewerLabels;
  current: ImageViewerItem | undefined;
  index: number;
  onClose(details: { source: ActionSource }): void;
}) {
  const { instance } = parts.usePart({}, "toolbar");
  const viewer = useContext(ViewerContext);
  const fade = useChromeFade(shown);
  const bar = instance.style("toolbar");
  const counter = instance.style("counter");
  const outer = useMemo(() => ({ position: "absolute", left: 0, right: 0, top }) as const, [top]);
  const share = viewer.onShare;
  const save = viewer.onSave;
  return (
    <View layout={outer} isUserInteractionEnabled={shown}>
      <View ref={fade} layout={bar.layout} style={bar.style}>
        <CloseButton.Root label={labels.close} onPress={onClose} />
        <Text {...counter.text} layout={{ flexGrow: 1, flexShrink: 1 }}>
          {viewer.counterLabel(position, count)}
        </Text>
        <View layout={{ flexDirection: "row", gap: 8, minWidth: 44 }}>
          {share && labels.share && current ? (
            <IconButton.Root label={labels.share} icon="square.and.arrow.up" variant="glass" onPress={() => share(current, index)} />
          ) : null}
          {save && labels.save && current ? (
            <IconButton.Root label={labels.save} icon="square.and.arrow.down" variant="glass" onPress={() => save(current, index)} />
          ) : null}
        </View>
      </View>
    </View>
  );
}

function CaptionBar({ shown, bottom, caption }: { shown: boolean; bottom: number; caption: string }) {
  const { instance } = parts.usePart({}, "caption");
  const fade = useChromeFade(shown);
  const { layout, style, text } = instance.style("caption");
  const tokens = instance.tokens;
  const outer = useMemo(
    () => ({ position: "absolute", left: 0, right: 0, bottom: bottom + tokens.spacing.md }) as const,
    [bottom, tokens.spacing.md],
  );
  return (
    <View layout={outer} isUserInteractionEnabled={false}>
      <View ref={fade} layout={layout} style={style}>
        <Text {...text}>{caption}</Text>
      </View>
    </View>
  );
}

type ViewerCallbacks = {
  counterLabel: (position: number, count: number) => string;
  zoomLabel: (scale: number) => string;
  maxZoom: number;
  doubleTapZoom: number;
  onShare?: (item: ImageViewerItem, index: number) => void;
  onSave?: (item: ImageViewerItem, index: number) => void;
};

const ViewerContext = createContext<ViewerCallbacks>({
  counterLabel: defaultCounterLabel,
  zoomLabel: defaultZoomLabel,
  maxZoom: 4,
  doubleTapZoom: 2.5,
});

/** One page: the zoomable image with its loading and error states. */
const Page = memo(function Page({
  item,
  selected,
  store,
  labels,
  onSingleTap,
}: {
  item: ImageViewerItem;
  selected: boolean;
  store: ImageStore;
  labels: ImageViewerLabels;
  onSingleTap(): void;
}) {
  const { instance } = parts.usePart({}, "page");
  const theme = useTheme();
  const viewer = useContext(ViewerContext);
  useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const entry = store.get(item);
  const zoom = useRef<NativeZoomView | null>(null);
  // Leaving a page returns it to the fitted scale, as the system photo viewer does.
  useEffect(() => {
    if (!selected) zoom.current?.resetZoom(false);
  }, [selected]);
  const onZoomChange = useStableCallback((scale: number) => {
    announce(viewer.zoomLabel(scale));
  });
  const status = (
    <PageStatus status={entry.status} item={item} store={store} labels={labels} tokens={instance.tokens} />
  );
  return (
    <View layout={fill}>
      {/* The native thumbnail preview covers the spinner. An error and its retry sit above it. */}
      {entry.status !== "error" && status}
      <ZoomViewHost
        ref={zoom}
        layout={fill}
        image={entry.status === "loaded" ? entry.image : undefined}
        maxZoom={viewer.maxZoom}
        doubleTapZoom={viewer.doubleTapZoom}
        reducedMotion={theme.reducedMotion}
        springDuration={theme.tokens.motion.spring.snappy.duration}
        springDamping={theme.tokens.motion.spring.snappy.dampingRatio}
        accessibilityText={item.alt}
        zoomInLabel={labels.zoomIn}
        zoomOutLabel={labels.zoomOut}
        onZoomChange={onZoomChange}
        onSingleTap={onSingleTap}
      />
      {entry.status === "error" && status}
    </View>
  );
});

function PageStatus({
  status,
  item,
  store,
  labels,
  tokens,
}: {
  status: ImageLoadStatus;
  item: ImageViewerItem;
  store: ImageStore;
  labels: ImageViewerLabels;
  tokens: ResolvedThemeTokens;
}) {
  const { instance } = parts.usePart({}, "status");
  if (status === "loaded") return null;
  const { layout, style, text } = instance.style("status");
  const center = { ...fill, alignItems: "center", justifyContent: "center" } as const;
  if (status === "error") {
    return (
      <View layout={center}>
        <View layout={layout} style={style}>
          <Text {...text}>{labels.error}</Text>
          <Button.Root label={labels.retry} variant="secondary" icon="arrow.clockwise" onPress={() => store.retry(item)} />
        </View>
      </View>
    );
  }
  return (
    <View layout={center} isUserInteractionEnabled={false}>
      <Progress.Root label={item.alt} variant="spinner" size="lg" />
    </View>
  );
}

export type ImageViewerTriggerProps = PartProps<ImageViewerPart> & {
  /** The image this thumbnail opens. */
  index: number;
  /** Spoken name, e.g. "Open photo, Lisbon at dusk". */
  label: string;
  hint?: string;
  layout?: SharedViewProps["layout"];
  children: ReactNode;
};

/**
 * A thumbnail that opens the viewer at its image. Its frame is where the image grows from and
 * returns to; the thumbnail hides while the image flies.
 */
function Trigger({ index, label, hint, layout, children, ...props }: ImageViewerTriggerProps) {
  const { instance, part } = parts.usePart(props, "trigger");
  const { sources } = instance;
  const register = useStableCallback((view: NativeViewSpec | null) => {
    if (view === null) return;
    sources.set(index, view);
    return () => {
      if (sources.get(index) === view) sources.delete(index);
    };
  });
  const onActivate = useStableCallback((fromTouch: boolean) => {
    const status = instance.openAt(index, "user", "trigger");
    if (fromTouch && (status === "accepted" || status === "requested")) impact("light");
  });
  const { layout: partLayout, style } = instance.style(part);
  const merged = useMemo(() => ({ overflow: "hidden", ...partLayout, ...layout }) as const, [partLayout, layout]);
  return (
    <Semantics
      ref={register}
      role="button"
      label={label}
      hint={hint}
      disabled={instance.disabled}
      onActivateWithOrigin={onActivate}
      layout={merged}
      style={style}
    >
      {children}
    </Semantics>
  );
}

/** Supplies the viewer's labels and callbacks to the pages and chrome. */
function Provider({ props, children }: { props: ImageViewerProps; children: ReactNode }) {
  const value = useMemo<ViewerCallbacks>(
    () => ({
      counterLabel: props.counterLabel ?? defaultCounterLabel,
      zoomLabel: props.zoomLabel ?? defaultZoomLabel,
      maxZoom: Math.max(props.maxZoom ?? 4, 1),
      doubleTapZoom: Math.max(props.doubleTapZoom ?? 2.5, 1),
      onShare: props.onShare,
      onSave: props.onSave,
    }),
    [props.counterLabel, props.zoomLabel, props.maxZoom, props.doubleTapZoom, props.onShare, props.onSave],
  );
  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>;
}

function ProvidedRoot(props: ImageViewerProps) {
  return (
    <Provider props={props}>
      <Root {...props} />
    </Provider>
  );
}

export const ImageViewer = { Root: ProvidedRoot, Trigger };
