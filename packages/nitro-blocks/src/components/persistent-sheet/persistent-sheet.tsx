import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Application, Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useSettleChange, useStableCallback, type ActionStatus, type Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { selectionChanged } from "../../native/actions/haptics";
import { withBoxShadow } from "../../native/layout/box-shadow";
import type { NativePersistentSheet } from "../../native/persistent-sheet/NativePersistentSheet.nitro";
import { PersistentSheetHost, SheetFollowerHost, SheetHandleHost } from "../../native/persistent-sheet/hosts";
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
  assertPersistentSheetLabels,
  clampPersistentSheetIndex,
  createPersistentSheetModel,
  persistentSheetPrimitive,
  persistentSheetReason,
  resolvePersistentSheetSnapPoints,
  type PersistentSheetActions,
  type PersistentSheetModel,
  type PersistentSheetNativeDetent,
  type PersistentSheetOptions,
  type PersistentSheetState,
} from "./primitive";

export type PersistentSheetPart = (typeof persistentSheetPrimitive.parts)[number];
export type PersistentSheetStyles = PartStyles<PersistentSheetPart, "persistent", "system", PersistentSheetState>;
/** The sheet's visible height in points and its progress from the lowest (0) to the highest (1) detent. */
export type PersistentSheetPosition = { height: number; progress: number };

export type PersistentSheetProps = PersistentSheetOptions & {
  /** Accessibility name of the sheet, e.g. "Places". */
  label: string;
  /** Accessibility name of the handle, e.g. "Sheet grabber". */
  handleLabel: string;
  /** Spoken name of each detent, in snap point order, e.g. "Collapsed", "Half height", "Full height". */
  detentLabels: readonly string[];
  /** Name of the handle's action that moves to the highest detent. */
  expandLabel: string;
  /** Name of the handle's action that moves to the lowest detent. */
  collapseLabel: string;
  /** Move to the highest detent when a text field inside the sheet gains focus. Defaults to true. */
  expandOnKeyboard?: boolean;
  /**
   * Called at most once per frame while the sheet moves. Prefer `PersistentSheet.Follow` for
   * views that move with the sheet: it tracks the sheet natively, without JavaScript.
   */
  onPositionChange?: (position: PersistentSheetPosition) => void;
  layout?: SharedViewProps["layout"];
  styles?: PersistentSheetStyles;
  api?: Controller<PersistentSheetActions>;
  agentId?: string;
  children: ReactNode;
};

type Instance = {
  context: StyleContext<"persistent", "system", PersistentSheetState>;
  style: PartStyleResolver<PersistentSheetPart>;
  props: PersistentSheetProps;
  native: NativePersistentSheet | null;
  detents: PersistentSheetNativeDetent[];
  detentLabels: string[];
  bind(view: NativePersistentSheet | null): void;
  nativeSnap(index: number, reason: string): void;
  position?(height: number, progress: number): void;
};

const parts = createParts<PersistentSheetPart, Instance>("PersistentSheet");

const fill = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;

const defaults: PersistentSheetStyles = {
  root: () => ({ layout: { flex: 1, overflow: "hidden" } }),
  content: ({ tokens }) => ({
    style: {
      background: tokens.colors.overlay,
      cornerRadius: tokens.radius.sheet,
      cornerCurve: "continuous",
      maskedCorners: ["topLeft", "topRight"],
    },
  }),
  handle: () => ({
    layout: { height: 44, alignSelf: "stretch", alignItems: "center", paddingTop: 8 },
  }),
  title: ({ tokens }) => ({
    layout: { paddingHorizontal: tokens.spacing.xl, paddingBottom: tokens.spacing.md },
    text: textStyle(tokens, "headline", tokens.colors.overlayForeground),
  }),
  follow: ({ tokens }) => ({ layout: { position: "absolute", bottom: tokens.spacing.md } }),
  scrim: ({ tokens }) => ({ style: { background: tokens.colors.backdrop } }),
};

/** Resolves a part's styles for a custom child inside `PersistentSheet.Root`. */
export function usePersistentSheetPart(props: PartProps<PersistentSheetPart>, defaultPart: PersistentSheetPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useModel(props: PersistentSheetProps) {
  const current = useRef(props);
  const native = useRef<NativePersistentSheet | null>(null);
  /** The detent the native sheet was last sent to or reported. */
  const shown = useRef<number | null>(null);
  const [model] = useState(() => {
    const sync = () => {
      const view = native.current;
      const index = model.read();
      if (!view || shown.current === index) return;
      view.snapTo(index, shown.current !== null);
      shown.current = index;
    };
    const model: PersistentSheetModel & { sync(): void } = {
      ...createPersistentSheetModel(() => current.current, () => sync()),
      sync,
    };
    return model;
  });
  return { current, native, shown, model };
}

function Root(props: PersistentSheetProps) {
  const theme = useTheme();
  const { tokens } = theme;
  const settleChange = useSettleChange();
  const { current, native, shown, model } = useModel(props);
  const [view, setView] = useState<NativePersistentSheet | null>(null);
  const local = useValueSnapshot(model.snapshot);
  const snapKey = JSON.stringify(props.snapPoints ?? null);
  // `snapKey` stands for the snap points' contents, so a new array literal per render is free.
  const detents = useMemo(() => resolvePersistentSheetSnapPoints(props.snapPoints), [snapKey]);
  assertPersistentSheetLabels(detents.length, props.detentLabels);
  const labelKey = props.detentLabels.join("\u0000");
  const detentLabels = useMemo(() => [...props.detentLabels], [labelKey]);
  // Render from this render's props: `model.read()` sees the owner's props only after commit.
  const index = clampPersistentSheetIndex(props.value ?? local, detents.length);
  const disabled = props.disabled ?? false;

  useLayoutEffect(() => model.mount(), [model]);
  useLayoutEffect(() => {
    current.current = props;
    model.reconcileDetents();
    model.sync();
  });
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const bind = useStableCallback((next: NativePersistentSheet | null) => {
    native.current = next;
    shown.current = null;
    setView(next);
    model.sync();
  });
  const nativeSnap = useStableCallback((next: number, nativeReason: string) => {
    shown.current = next;
    const reason = persistentSheetReason(nativeReason);
    const changed = model.read() !== next;
    const status = model.nativeChange(next, reason);
    const giveFeedback = (settled: ActionStatus) => {
      if (changed && settled === "accepted" && (reason === "drag" || reason === "handle")) selectionChanged();
    };
    if (status === "requested") void settleChange(status, next, model.read).then(giveFeedback);
    else {
      if (status !== "accepted") model.sync();
      giveFeedback(status);
    }
  });
  const notifyPosition = useStableCallback((height: number, progress: number) => {
    current.current.onPositionChange?.({ height, progress });
  });

  const state: PersistentSheetState = {
    index,
    count: detents.length,
    expanded: index === detents.length - 1,
    disabled,
  };
  const { context, style } = usePartStyles<PersistentSheetPart, "persistent", "system", PersistentSheetState>(
    tokens, "persistent", "system", state, defaults, props.styles,
  );

  const agentActions = useMemo(
    () => ({
      snapTo: action(
        (input): input is number => typeof input === "number" && Number.isInteger(input),
        (input, source) => settleChange(model.actions.snapTo(input, source), input, model.read),
      ),
      expand: action(noArgs, (_, source) =>
        settleChange(model.actions.expand(source), model.count() - 1, model.read)),
      collapse: action(noArgs, (_, source) => settleChange(model.actions.collapse(source), 0, model.read)),
    }),
    [model, settleChange],
  );
  useAgentControl(props.agentId, {
    component: "PersistentSheet",
    role: "sheet",
    name: props.label,
    value: detentLabels[index] ?? null,
    range: { min: 0, max: detents.length - 1, step: 1 },
    options: detentLabels.map((name, key) => ({ key: String(key), name })),
    state: { disabled },
    actions: agentActions,
  });

  const instance = useShallowStable({
    context,
    style,
    props: useShallowStable(props),
    native: view,
    detents,
    detentLabels,
    bind,
    nativeSnap,
    position: props.onPositionChange ? notifyPosition : undefined,
  } satisfies Instance);
  const root = style("root");
  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children}
      </View>
    </parts.Provider>
  );
}

function Content({ children, ...props }: PartProps<PersistentSheetPart> & { children: ReactNode }) {
  const theme = useTheme();
  const { tokens } = theme;
  const { instance } = parts.usePart(props, "content");
  const { layout, style } = usePersistentSheetPart(props, "content");
  const { detents, bind, nativeSnap, position } = instance;
  const { label, expandOnKeyboard = true, disabled = false } = instance.props;
  const spring = tokens.motion.spring.snappy;
  return (
    <PersistentSheetHost
      ref={bind}
      layout={{ ...layout, ...fill }}
      style={withBoxShadow(style, Application.supportsShadows, tokens.shadow.overlay)}
      detents={detents}
      springResponse={spring.duration}
      springDamping={spring.dampingRatio}
      reduceMotion={theme.reducedMotion}
      dragEnabled={!disabled}
      expandOnKeyboard={expandOnKeyboard}
      label={label}
      onSnap={nativeSnap}
      onPosition={position}
    >
      {children}
    </PersistentSheetHost>
  );
}

function Handle({ children, ...props }: PartProps<PersistentSheetPart> & { children?: ReactNode }) {
  const { tokens } = useTheme();
  const { instance } = parts.usePart(props, "handle");
  const { layout, style } = usePersistentSheetPart(props, "handle");
  const { native, detentLabels } = instance;
  const { handleLabel, expandLabel, collapseLabel } = instance.props;
  return (
    <SheetHandleHost
      layout={layout}
      style={style}
      sheet={native ?? undefined}
      label={handleLabel}
      detentLabels={detentLabels}
      expandLabel={expandLabel}
      collapseLabel={collapseLabel}
      pressOpacity={tokens.motion.pressedOpacity}
      pressReleaseDuration={tokens.motion.duration.stateChange}
    >
      <View>
        {children ?? (
          <View
            layout={{ width: 36, height: 5 }}
            style={{ background: tokens.colors.muted, opacity: 0.5, cornerRadius: tokens.radius.full }}
          />
        )}
      </View>
    </SheetHandleHost>
  );
}

function Title({ children, ...props }: PartProps<PersistentSheetPart> & { children: string }) {
  const { text, ...view } = usePersistentSheetPart(props, "title");
  return (
    <Semantics role="text" label={children} heading {...view}>
      <Text {...text}>{children}</Text>
    </Semantics>
  );
}

type FollowProps = PartProps<PersistentSheetPart> & {
  /** Edge the view sits at; mirrored in right-to-left layouts. Defaults to `end`. */
  side?: "start" | "end";
  children: ReactNode;
};

/**
 * Rides up with the sheet's top edge, natively on every frame, and fades out between the two
 * highest detents. Use it for floating controls over the content behind, e.g. a locate button.
 */
function Follow({ side = "end", children, ...props }: FollowProps) {
  const { tokens } = useTheme();
  const { instance } = parts.usePart(props, "follow");
  const { layout, style } = usePersistentSheetPart(props, "follow");
  const edge = side === "end" ? { right: tokens.spacing.lg } : { left: tokens.spacing.lg };
  return (
    <SheetFollowerHost
      layout={{ ...edge, ...layout }}
      style={style}
      sheet={instance.native ?? undefined}
      effect="ride"
      mirrorForRightToLeft
    >
      {children}
    </SheetFollowerHost>
  );
}

/**
 * A fixed layer behind the sheet that fades in between the two highest detents, so the content
 * behind stays visible and interactive below them. A tap lowers the sheet one detent.
 */
function Scrim(props: PartProps<PersistentSheetPart>) {
  const { instance } = parts.usePart(props, "scrim");
  const { layout, style } = usePersistentSheetPart(props, "scrim");
  return (
    <SheetFollowerHost
      layout={{ ...layout, ...fill }}
      style={style}
      sheet={instance.native ?? undefined}
      effect="scrim"
    />
  );
}

export const PersistentSheet = { Root, Content, Handle, Title, Follow, Scrim };
