import { memo, useContext, useMemo, type ReactNode } from "react";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { Icon } from "../../native/icon";
import { MaterialGroup } from "../../native/material";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme, type ResolvedThemeTokens } from "../../theme";
import { Capsule, CapsuleContext } from "./capsule";
import { toolbarPaintsGlass, type ToolbarSize, type ToolbarVariant } from "./primitive";
import { toolbarMetrics, toolbarStyles, type ToolbarPart, type ToolbarStyles } from "./styles";
import { useToolbarAction, type ToolbarActionControl } from "./use-toolbar-action";

export type ToolbarProps = Pick<SharedViewProps, "layout"> & {
  /** Defaults to `regular` glass. `solid` is always opaque. */
  variant?: ToolbarVariant;
  /** Capsule height: `sm` (compact), `md` (regular), `lg`. Defaults to `md`. */
  size?: ToolbarSize | "compact" | "regular";
  /** Default title when no children are supplied. */
  title?: string;
  /** Draws one capsule behind the whole toolbar instead of one per group or action. */
  bar?: boolean;
  styles?: ToolbarStyles;
  children?: ReactNode;
};

type ToolbarInstance = {
  tokens: ResolvedThemeTokens;
  variant: ToolbarVariant;
  size: ToolbarSize;
  glass: boolean;
  style: PartStyleResolver<ToolbarPart>;
  styles?: ToolbarStyles;
};

const parts = createParts<ToolbarPart, ToolbarInstance>("Toolbar");

/** Resolve a part's style inside `Toolbar.Root`, for custom children that opt in with `part`. */
export function useToolbarPart(props: PartProps<ToolbarPart>, defaultPart: ToolbarPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

/**
 * A row of floating commands. Groups and lone actions each sit on a Liquid Glass capsule, and a
 * glass container merges capsules that come close, as iOS toolbars do.
 */
function Root({
  variant = "regular",
  size: requestedSize = "md",
  title,
  bar = false,
  styles,
  layout,
  children,
}: ToolbarProps) {
  const { tokens, material } = useTheme();
  const size = requestedSize === "compact" ? "sm" : requestedSize === "regular" ? "md" : requestedSize;
  const glass = toolbarPaintsGlass(variant, material);
  const { style } = usePartStyles(
    tokens,
    variant,
    size,
    { glass, disabled: false, prominent: false, grouped: bar },
    toolbarStyles,
    styles, "toolbar",
  );
  const instance = useMemo(
    () => ({ tokens, variant, size, glass, style, styles }),
    [tokens, variant, size, glass, style, styles],
  );
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  const content = children ?? (title === undefined ? null : <Title>{title}</Title>);
  const capsule = useMemo(() => {
    const { height, padding } = toolbarMetrics[size];
    return {
      layout: { ...merged, paddingHorizontal: padding },
      style: { cornerRadius: height / 2, cornerCurve: "continuous", ...root.style } as const,
    };
  }, [merged, size, root.style]);
  if (bar) {
    return (
      <parts.Provider instance={instance}>
        <CapsuleContext.Provider value>
          <Capsule variant={variant} layout={capsule.layout} style={capsule.style}>
            {content}
          </Capsule>
        </CapsuleContext.Provider>
      </parts.Provider>
    );
  }
  return (
    <parts.Provider instance={instance}>
      {glass ? (
        <MaterialGroup spacing={tokens.spacing.sm} layout={merged}>
          {content}
        </MaterialGroup>
      ) : (
        <View layout={merged} style={root.style}>{content}</View>
      )}
    </parts.Provider>
  );
}

type SideProps = PartProps<ToolbarPart> & { children?: ReactNode };

function Side({ children, part, defaultPart }: SideProps & { defaultPart: "leading" | "trailing" }) {
  const { instance, part: resolved } = parts.usePart({ part }, defaultPart);
  const inCapsule = useContext(CapsuleContext);
  const { layout, style } = instance.style(resolved);
  const useGlassContainer = instance.glass && !inCapsule;
  const gap = layout?.gap;
  const glassLayout = useMemo(() => ({ ...sideContainerLayout, gap }), [gap]);
  // Default slots share the root's spacing and keep their effects in its glass container.
  if (useGlassContainer && resolved === defaultPart && instance.styles?.[resolved] === undefined) {
    return <>{children}</>;
  }
  return (
    <View layout={layout} style={style}>
      {useGlassContainer ? (
        <MaterialGroup spacing={instance.tokens.spacing.sm} layout={glassLayout}>
          {children}
        </MaterialGroup>
      ) : children}
    </View>
  );
}

const sideContainerLayout = { flexDirection: "row", alignItems: "center" } as const;

const Leading = memo(function Leading(props: SideProps) {
  return <Side {...props} defaultPart="leading" />;
});

const Trailing = memo(function Trailing(props: SideProps) {
  return <Side {...props} defaultPart="trailing" />;
});

const spacer = { flexGrow: 1 } as const;

/** Takes the free width, e.g. between leading and trailing actions when there is no title. */
const Spacer = memo(function Spacer() {
  return <View layout={spacer} />;
});

/** The bar's title, a heading for VoiceOver. It sits on the content, never on glass. */
const Title = memo(function Title({
  children,
  subtitle,
  align = "center",
  ...props
}: PartProps<ToolbarPart> & { children: string; subtitle?: string; align?: "center" | "leading" }) {
  const { text, layout, style } = useToolbarPart(props, "title");
  const sub = useToolbarPart({}, "subtitle");
  const aligned = useMemo(
    () => ({ ...layout, alignItems: align === "center" ? "center" : "flex-start" }) as const,
    [layout, align],
  );
  return (
    <Semantics
      role="text"
      heading
      label={subtitle === undefined ? children : `${children}, ${subtitle}`}
      layout={aligned}
      style={style}
    >
      <Text {...text}>{children}</Text>
      {subtitle === undefined ? null : <Text {...sub.text}>{subtitle}</Text>}
    </Semantics>
  );
});

/** Several actions on one capsule, e.g. share and edit. */
const Group = memo(function Group({ children, ...props }: PartProps<ToolbarPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "group");
  const inCapsule = useContext(CapsuleContext);
  const { layout, style } = instance.style(part);
  if (inCapsule) return <View layout={layout} style={style}>{children}</View>;
  return (
    <CapsuleContext.Provider value>
      <Capsule variant={instance.variant} layout={layout} style={style}>
        {children}
      </Capsule>
    </CapsuleContext.Provider>
  );
});

export type ToolbarActionProps = PartProps<ToolbarPart> &
  ToolbarActionControl & {
    /** SF Symbol. Without one the action shows its label as text. */
    symbol?: string;
    /** The bar's primary action, with an accent capsule when it stands alone (e.g. Done). */
    prominent?: boolean;
    hint?: string;
  };

const noLayoutBorder = { borderWidth: 0 } as const;
const overlayBorder = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderWidth: 1 } as const;

/** One command. Alone it gets its own glass circle; inside a group it shares the group's capsule. */
const Action = memo(function Action({ symbol, prominent = false, hint, part, ...control }: ToolbarActionProps) {
  const { instance } = parts.usePart({ part }, "action");
  const grouped = useContext(CapsuleContext);
  const disabled = control.disabled ?? false;
  const { style } = usePartStyles(
    instance.tokens,
    instance.variant,
    instance.size,
    { glass: instance.glass, disabled, prominent, grouped },
    toolbarStyles,
    instance.styles, "toolbar",
  );
  const onActivate = useToolbarAction(control);
  const action = style(part ?? "action");
  const outlined = !grouped && !instance.glass && !prominent;
  const borderStyle = useMemo(() => ({
    cornerRadius: action.style?.cornerRadius,
    cornerCurve: action.style?.cornerCurve,
    borderColor: action.style?.borderColor ?? instance.tokens.colors.border,
  }), [action.style, instance.tokens]);
  const content =
    symbol === undefined ? (
      <Text {...style("actionLabel").text}>{control.label}</Text>
    ) : (
      <Icon symbol={symbol} size={action.text?.fontSize} color={action.text?.color} />
    );
  const button = (
    <Semantics
      role="button"
      label={control.label}
      hint={hint}
      disabled={disabled}
      onActivateWithOrigin={onActivate}
      layout={action.layout}
      style={grouped ? action.style : undefined}
    >
      {content}
    </Semantics>
  );
  if (grouped) return button;
  return (
    <Capsule
      variant={instance.variant}
      prominent={prominent}
      interactive={!disabled}
      layout={outlined ? noLayoutBorder : undefined}
      style={action.style}
    >
      {button}
      {outlined ? <View isUserInteractionEnabled={false} layout={overlayBorder} style={borderStyle} /> : null}
    </Capsule>
  );
});

export const Toolbar = { Root, Leading, Title, Spacer, Trailing, Group, Action };
