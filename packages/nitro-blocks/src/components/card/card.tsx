import { memo, useMemo, type ReactNode } from "react";
import { Application, Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { MaterialView } from "../../native/material";
import { withBoxShadow } from "../../native/layout/box-shadow";
import { PressScaleHost } from "../../native/layout/press-scale-host";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver } from "../../parts";
import { useTheme } from "../../theme";
import { cardCastsShadow, cardMaterial, type CardSize, type CardVariant } from "./primitive";
import { cardStyles, pressableCardLayout, type CardStyles } from "./styles";
import type { CardPart } from "./types";
import { useCardPress, type CardPressControl } from "./use-card";

type CardBaseProps = Pick<SharedViewProps, "layout"> & {
  /** Defaults to `default`: the surface fill with the surface shadow in light mode. */
  variant?: CardVariant;
  /** Padding and type size. Defaults to `md`. */
  size?: CardSize;
  /** Builds the default header when the card has no children. */
  title?: string;
  description?: string;
  styles?: CardStyles;
  children?: ReactNode;
};

/** A static card groups content; its children keep their own semantics and actions. */
export type CardStaticProps = CardBaseProps & { onPress?: undefined };
/** A pressable card is one button: put no other controls inside it. */
export type CardPressableProps = CardBaseProps & CardPressControl;
export type CardProps = CardStaticProps | CardPressableProps;

type CardInstance = { style: PartStyleResolver<CardPart>; pressable: boolean };
const parts = createParts<CardPart, CardInstance>("Card");

/** Resolve a part's style inside `Card.Root`, for custom children that opt in with `part`. */
export function useCardPart(props: PartProps<CardPart>, defaultPart: CardPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const fill = { flexGrow: 1 } as const;

function useCard(props: CardBaseProps, pressable: boolean, disabled: boolean) {
  const { tokens } = useTheme();
  const variant = props.variant ?? "default";
  const { style } = usePartStyles(
    tokens,
    variant,
    props.size ?? "md",
    { pressable, disabled },
    cardStyles,
    props.styles, "card",
  );
  const instance = useMemo(() => ({ style, pressable }), [style, pressable]);
  const content = props.children ?? (
    <Header>
      {props.title === undefined ? null : <Title>{props.title}</Title>}
      {props.description === undefined ? null : <Description>{props.description}</Description>}
    </Header>
  );
  return { variant, instance, content };
}

/** The visible card: a token surface (with the light-mode shadow) or Liquid Glass. */
function CardSurface({
  variant,
  style,
  layout,
  children,
}: {
  variant: CardVariant;
  style: PartStyleResolver<CardPart>;
  layout?: SharedViewProps["layout"];
  children: ReactNode;
}) {
  const { tokens } = useTheme();
  const root = style("root");
  const merged = useMemo(() => ({ ...root.layout, ...layout }), [root.layout, layout]);
  const shadow = cardCastsShadow(variant) && tokens.shadow.surface.length > 0 ? tokens.shadow.surface : undefined;
  const surfaceStyle = useMemo(
    () => withBoxShadow(root.style, Application.supportsShadows, shadow),
    [root.style, shadow],
  );
  if (cardMaterial(variant) === "glass") {
    return (
      <MaterialView layout={merged} style={surfaceStyle}>
        {children}
      </MaterialView>
    );
  }
  return (
    <View layout={merged} style={surfaceStyle}>
      {children}
    </View>
  );
}

function StaticRoot(props: CardStaticProps) {
  const { variant, instance, content } = useCard(props, false, false);
  return (
    <parts.Provider instance={instance}>
      <CardSurface variant={variant} style={instance.style} layout={props.layout}>
        {content}
      </CardSurface>
    </parts.Provider>
  );
}

function PressableRoot(props: CardPressableProps) {
  const disabled = props.disabled ?? false;
  const { variant, instance, content } = useCard(props, true, disabled);
  const { tokens, reducedMotion } = useTheme();
  const onActivate = useCardPress(props);
  return (
    <parts.Provider instance={instance}>
      <PressScaleHost
        pressedScale={tokens.motion.pressedScale}
        animated={!reducedMotion}
        pressInDuration={tokens.motion.duration.pressIn}
        releaseDuration={tokens.motion.spring.snappy.duration}
        releaseDampingRatio={tokens.motion.spring.snappy.dampingRatio}
        layout={props.layout}
      >
        <Semantics
          role="button"
          label={props.label}
          hint={props.hint}
          disabled={disabled}
          onActivateWithOrigin={onActivate}
          // The card scales as a whole; dimming it would make all its text flicker. Without
          // motion the dim is the press.
          pressLook={reducedMotion ? "dim" : "none"}
          layout={pressableCardLayout}
        >
          <Semantics accessibilityHidden disabled isUserInteractionEnabled={false} layout={fill}>
            <CardSurface variant={variant} style={instance.style} layout={fill}>
              {content}
            </CardSurface>
          </Semantics>
        </Semantics>
      </PressScaleHost>
    </parts.Provider>
  );
}

function Root(props: CardProps) {
  return props.onPress === undefined ? (
    <StaticRoot {...props} onPress={undefined} />
  ) : (
    <PressableRoot {...props} />
  );
}

const Header = memo(function Header({
  children,
  ...props
}: PartProps<CardPart> & { children?: ReactNode }) {
  const { layout, style } = useCardPart(props, "header");
  return (
    <View layout={layout} style={style}>
      {children}
    </View>
  );
});

/** The card's heading. VoiceOver can jump to it with the headings rotor. */
const Title = memo(function Title({ children, ...props }: PartProps<CardPart> & { children: string }) {
  const { instance, part } = parts.usePart(props, "title");
  const { text, ...view } = instance.style(part);
  if (instance.pressable) return <Text {...view} {...text}>{children}</Text>;
  return (
    <Semantics role="text" heading label={children} {...view}>
      <Text {...text}>{children}</Text>
    </Semantics>
  );
});

const Description = memo(function Description({
  children,
  ...props
}: PartProps<CardPart> & { children: string }) {
  const { text, ...view } = useCardPart(props, "description");
  return (
    <Text {...view} {...text}>
      {children}
    </Text>
  );
});

/** Main content. A string renders as body text; anything else lays out in a column. */
const Body = memo(function Body({ children, ...props }: PartProps<CardPart> & { children?: ReactNode }) {
  const { text, ...view } = useCardPart(props, "body");
  return typeof children === "string" ? (
    <Text {...view} {...text}>
      {children}
    </Text>
  ) : (
    <View {...view}>{children}</View>
  );
});

/** Actions or metadata in a wrapping row. A string renders as a footnote. */
const Footer = memo(function Footer({
  children,
  ...props
}: PartProps<CardPart> & { children?: ReactNode }) {
  const { text, ...view } = useCardPart(props, "footer");
  return typeof children === "string" ? (
    <Text {...view} {...text}>
      {children}
    </Text>
  ) : (
    <View {...view}>{children}</View>
  );
});

export const Card = { Root, Header, Title, Description, Body, Footer };
