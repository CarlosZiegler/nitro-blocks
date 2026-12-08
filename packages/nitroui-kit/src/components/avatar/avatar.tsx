import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Image, Text, View, type ImageProps, type SharedViewProps } from "nitro-ui-renderer";
import type { Image as NativeImage, ImageLoader } from "nitro-ui-renderer/hybrids";
import { useAgentControl } from "../../agent";
import type { ActionDetails, ActionSource, ChangeStatus, Controller } from "../../core";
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
import { useTheme } from "../../theme";
import { AvatarGroup } from "./avatar-group";
import {
  avatarAgentIdentity,
  avatarPixels,
  avatarPrimitive,
  avatarSwatchFor,
  initialsFor,
  normalizeAvatarSize,
  resolveAvatarInitialStatus,
  shouldShowAvatarFallback,
  shouldShowAvatarImage,
  transitionAvatarStatus,
  type AvatarActions,
  type AvatarImageStatus,
  type AvatarSize,
  type AvatarSizeInput,
  type AvatarState,
  type AvatarVariant,
} from "./primitive";

export type AvatarPart = (typeof avatarPrimitive.parts)[number];
type AvatarStyles = PartStyles<AvatarPart, AvatarVariant, AvatarSize, AvatarState>;
type AvatarStyleContext = StyleContext<AvatarVariant, AvatarSize, AvatarState>;

export type AvatarImageSourceProps =
  | { image?: undefined; sourceKey?: string }
  | { image?: ImageProps["image"]; sourceKey: string };

export type AvatarProps = Pick<SharedViewProps, "layout"> &
  AvatarImageSourceProps & {
    name?: string;
    label?: string;
    variant?: AvatarVariant;
    size?: AvatarSizeInput;
    decorative?: boolean;
    status?: AvatarImageStatus;
    onStatusChange?: (status: AvatarImageStatus, details: ActionDetails) => void;
    styles?: AvatarStyles;
    api?: Controller<AvatarActions>;
    agentId?: string;
    children?: ReactNode;
  };

export type AvatarImageProps = PartProps<AvatarPart> & AvatarImageSourceProps;

type AvatarInstance = {
  context: AvatarStyleContext;
  style: PartStyleResolver<AvatarPart>;
  name?: string;
  image?: ImageProps["image"];
  resolvedImage?: NativeImage;
  sourceKey?: string;
  scheme: "light" | "dark";
  transitionStatus(next: AvatarImageStatus, source: ActionSource): ChangeStatus;
};

const parts = createParts<AvatarPart, AvatarInstance>("Avatar");

function cornerRadiusFor(variant: AvatarVariant, pixels: number): number {
  return variant === "circle" ? pixels / 2 : Math.round(pixels * 0.25);
}

const defaults: AvatarStyles = {
  root: ({ variant, size }) => {
    const pixels = avatarPixels(size);
    return {
      layout: {
        width: pixels,
        height: pixels,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      },
      style: {
        cornerRadius: cornerRadiusFor(variant, pixels),
        cornerCurve: "continuous",
      },
    };
  },
  image: ({ variant, size }) => {
    const pixels = avatarPixels(size);
    return {
      layout: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: pixels,
        height: pixels,
      },
      style: {
        cornerRadius: cornerRadiusFor(variant, pixels),
        cornerCurve: "continuous",
      },
    };
  },
  fallback: ({ tokens: { colors }, variant, size, state }) => {
    const pixels = avatarPixels(size);
    return {
      layout: {
        width: pixels,
        height: pixels,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: state.initials ? 0 : 1,
      },
      style: {
        background: colors.surface,
        borderColor: colors.border,
        cornerRadius: cornerRadiusFor(variant, pixels),
        cornerCurve: "continuous",
      },
      text: {
        color: colors.muted,
        fontSize: Math.round(pixels * 0.4),
        fontWeight: "semibold",
      },
    };
  },
};

function withAvatarSwatch(swatch?: { bg: string; fg: string }): AvatarStyles {
  if (!swatch) return defaults;
  return {
    ...defaults,
    fallback: (ctx) => {
      const base = defaults.fallback!(ctx);
      return {
        ...base,
        style: { ...base.style, background: swatch.bg },
        text: { ...base.text, color: swatch.fg },
      };
    },
  };
}

export function useAvatarPart(props: PartProps<AvatarPart>, defaultPart: AvatarPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function isImageLoader(image: ImageProps["image"]): image is ImageLoader {
  return (
    typeof image === "object" &&
    image !== null &&
    "loadImage" in image &&
    typeof (image as { loadImage?: unknown }).loadImage === "function"
  );
}

function assertSourceKey(image: ImageProps["image"], sourceKey: string | undefined) {
  if (image !== undefined && (!sourceKey || sourceKey.length === 0)) {
    throw new Error("Avatar requires a non-empty sourceKey whenever an image is provided.");
  }
}

function AvatarAgentNode({
  agentId,
  name,
  initials,
  text,
}: {
  agentId?: string;
  name: string;
  initials: string;
  text?: string;
}) {
  useAgentControl(agentId, {
    component: "Avatar",
    role: "image",
    name,
    value: initials || null,
    text,
    actions: {},
  });
  return null;
}

function Root({
  name,
  label,
  image,
  sourceKey,
  variant = "circle",
  size = 40,
  decorative = false,
  status: controlledStatus,
  onStatusChange,
  styles,
  layout,
  api,
  agentId,
  children,
}: AvatarProps) {
  assertSourceKey(image, sourceKey);
  const { tokens, scheme } = useTheme();
  const sizeKey = normalizeAvatarSize(size);
  const hasImage = image !== undefined;
  const asyncLoader = isImageLoader(image);
  const initialStatus = resolveAvatarInitialStatus(hasImage, asyncLoader);

  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loaded, setLoaded] = useState<
    { key: string | undefined; source: ImageProps["image"]; image: NativeImage } | undefined
  >(undefined);
  const [internal, setInternal] = useState<{
    key: string | undefined;
    source: ImageProps["image"];
    status: AvatarImageStatus;
  }>(() => ({ key: sourceKey, source: image, status: initialStatus }));
  const currentInternalStatus =
    internal.key === sourceKey && internal.source === image ? internal.status : initialStatus;
  const resolvedStatus = controlledStatus ?? currentInternalStatus;
  const resolvedImage: NativeImage | undefined = !hasImage
    ? undefined
    : asyncLoader
      ? loaded && loaded.key === sourceKey && loaded.source === image
        ? loaded.image
        : undefined
      : image;
  const initials = useMemo(() => initialsFor(name), [name]);
  const swatch = initials && name ? avatarSwatchFor(name, scheme) : undefined;
  const styleDefaults = useMemo(() => withAvatarSwatch(swatch), [swatch]);

  const state: AvatarState = useMemo(
    () => ({
      status: resolvedStatus,
      hasImage,
      initials,
      decorative,
    }),
    [resolvedStatus, hasImage, initials, decorative],
  );

  const latest = useRef({
    state,
    status: resolvedStatus,
    controlled: controlledStatus !== undefined,
    sourceKey,
    image,
    initialStatus,
    onStatusChange,
  });
  useLayoutEffect(() => {
    latest.current = {
      state,
      status: resolvedStatus,
      controlled: controlledStatus !== undefined,
      sourceKey,
      image,
      initialStatus,
      onStatusChange,
    };
  });

  const transitionStatus = useCallback(
    (next: AvatarImageStatus, source: ActionSource = "api"): ChangeStatus =>
      transitionAvatarStatus({
        current: latest.current.status,
        next,
        controlled: latest.current.controlled,
        source,
        onStatusChange: latest.current.onStatusChange,
        commit(committed) {
          latest.current.status = committed;
          latest.current.state = { ...latest.current.state, status: committed };
          setInternal({
            key: latest.current.sourceKey,
            source: latest.current.image,
            status: committed,
          });
        },
      }),
    [],
  );

  useEffect(() => {
    if (!isImageLoader(image)) return;
    let active = true;
    image.loadImage().then(
      (nativeImage) => {
        if (!active) return;
        setLoaded({ key: sourceKey, source: image, image: nativeImage });
        transitionStatus("loaded", "api");
      },
      () => {
        if (!active) return;
        setLoaded(undefined);
        transitionStatus("error", "api");
      },
    );
    return () => {
      active = false;
    };
  }, [image, sourceKey, loadAttempt, transitionStatus]);

  const controller = useMemo<AvatarActions>(
    () => ({
      setStatus(next, source = "api") {
        return transitionStatus(next, source);
      },
      reset(source = "api") {
        const result = transitionStatus(latest.current.initialStatus, source);
        if (result !== "refused" && isImageLoader(latest.current.image)) {
          setLoaded(undefined);
          setLoadAttempt((attempt) => attempt + 1);
        }
        return result;
      },
      getState: () => latest.current.state,
    }),
    [transitionStatus],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const accessibleName = label ?? name?.trim() ?? "";
  const styled = usePartStyles(tokens, variant, sizeKey, state, styleDefaults, styles, "avatar");
  const instance = useShallowStable<AvatarInstance>({
    context: styled.context,
    style: styled.style,
    name,
    image,
    resolvedImage,
    sourceKey,
    scheme,
    transitionStatus,
  });
  const root = instance.style("root");

  const body = children ?? (
    <>
      <Fallback />
      <AvatarImage />
    </>
  );

  const agentKey = avatarAgentIdentity(agentId, sourceKey);
  return (
    <parts.Provider instance={instance}>
      {!decorative && accessibleName ? (
        <AvatarAgentNode
          agentId={agentKey}
          name={accessibleName}
          initials={initials}
          text={name?.trim() || undefined}
        />
      ) : null}
      <Semantics
        role={decorative ? undefined : "image"}
        label={decorative ? undefined : accessibleName || undefined}
        accessibilityHidden={decorative}
        layout={{ ...root.layout, ...layout }}
        style={root.style}
      >
        {body}
      </Semantics>
    </parts.Provider>
  );
}

const AvatarImage = memo(function AvatarImage({
  image: imageOverride,
  sourceKey: sourceKeyOverride,
  ...props
}: AvatarImageProps) {
  const { instance, part } = parts.usePart(props, "image");
  assertSourceKey(imageOverride, sourceKeyOverride);
  const effectiveSourceKey = sourceKeyOverride ?? instance.sourceKey;
  const [overrideLoaded, setOverrideLoaded] = useState<
    { key: string | undefined; source: ImageProps["image"]; image: NativeImage } | undefined
  >(undefined);

  useEffect(() => {
    if (!isImageLoader(imageOverride)) return;
    let active = true;
    imageOverride.loadImage().then(
      (nativeImage) => {
        if (!active) return;
        setOverrideLoaded({
          key: effectiveSourceKey,
          source: imageOverride,
          image: nativeImage,
        });
        instance.transitionStatus("loaded", "api");
      },
      () => {
        if (!active) return;
        setOverrideLoaded(undefined);
        instance.transitionStatus("error", "api");
      },
    );
    return () => {
      active = false;
    };
  }, [imageOverride, effectiveSourceKey, instance.transitionStatus]);

  const rawImage = imageOverride ?? instance.image;
  const hasImage = rawImage !== undefined;
  const status = instance.context.state.status;
  if (!shouldShowAvatarImage(hasImage, status)) return null;

  const displayImage: NativeImage | undefined =
    imageOverride !== undefined
      ? isImageLoader(imageOverride)
        ? overrideLoaded &&
          overrideLoaded.key === effectiveSourceKey &&
          overrideLoaded.source === imageOverride
          ? overrideLoaded.image
          : undefined
        : imageOverride
      : instance.resolvedImage;

  const { layout, style } = instance.style(part);
  return (
    <Image
      image={status === "loaded" ? displayImage : undefined}
      recyclingKey={effectiveSourceKey}
      resizeMode="cover"
      layout={layout}
      style={style}
    />
  );
});

const Fallback = memo(function Fallback({
  children,
  ...props
}: PartProps<AvatarPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "fallback");
  const { hasImage, status, initials } = instance.context.state;
  if (!shouldShowAvatarFallback(hasImage, status)) return null;

  const { layout, style, text } = instance.style(part);
  return (
    <View layout={layout} style={style}>
      {children ?? <Text {...text}>{initials || "?"}</Text>}
    </View>
  );
});

export const Avatar = { Root, Image: AvatarImage, Fallback, Group: AvatarGroup };
