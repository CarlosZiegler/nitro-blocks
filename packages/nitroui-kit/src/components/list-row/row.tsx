import {
  Children,
  isValidElement,
  useContext,
  useMemo,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { AgentScope } from "../../agent";
import { Icon as Glyph } from "../../native/icon";
import { Semantics } from "../../native/semantics";
import { usePartStyles, type PartProps } from "../../parts";
import { useTheme } from "../../theme";
import { rowParts, SectionContext } from "./context";
import {
  Checkmark,
  Chevron,
  Content,
  Description,
  Detail,
  hasRowIcon,
  Icon,
  Leading,
  RowDivider,
  Title,
  Trailing,
} from "./parts";
import {
  resolveAccessory,
  spokenRowLabel,
  trailingPlacement,
  type ListRowAccessory,
  type ListRowIconTint,
  type ListRowSize,
  type ListRowVariant,
} from "./primitive";
import { listRowStyles, type ListRowPart, type ListRowStyles } from "./styles";
import { useListRowControl, type ListRowControl } from "./use-list-row";

export type ListRowProps = Pick<SharedViewProps, "layout"> &
  Omit<ListRowControl, "variant" | "disabled"> & {
    /** Secondary line under the title. */
    description?: string;
    /** SF Symbol for the leading tile. */
    icon?: string;
    /**
     * Image for the tile where `icon` has no glyph, e.g. an imported `.svg` for Android, which has
     * no SF Symbols. Without either, the row shows no tile rather than an empty one.
     */
    iconFallback?: ImageLoader;
    iconTint?: ListRowIconTint;
    /** Trailing glyph. Choice rows show a checkmark while selected by default. */
    accessory?: ListRowAccessory;
    hint?: string;
    variant?: ListRowVariant;
    size?: ListRowSize;
    disabled?: boolean;
    styles?: ListRowStyles;
    /**
     * Replaces the default icon, title, description and detail. `Trailing` content with a control
     * stays outside the row button; text, glyphs and `decorative` content stay inside it.
     */
    children?: ReactNode;
  };

type TrailingElement = ReactElement<{ part?: ListRowPart; children?: ReactNode; decorative?: boolean }>;

function isTrailingElement(child: ReactNode): child is TrailingElement {
  if (!isValidElement(child)) return false;
  const element = child as TrailingElement;
  return element.type === Trailing || element.props.part === "trailing";
}

const isGlyph = (child: ReactNode) => isValidElement(child) && child.type === Glyph;

/** Trailing content with a control (a switch, a button) keeps its own accessibility and touch target. */
function isInteractiveTrailing(child: ReactNode): child is TrailingElement {
  if (!isTrailingElement(child)) return false;
  return trailingPlacement(child.props.decorative, child.props.children, isGlyph) === "outside";
}

function isLeadingElement(child: ReactNode) {
  if (!isValidElement<ComponentProps<typeof Icon>>(child)) return false;
  return child.type === Leading || (child.type === Icon && hasRowIcon(child.props.symbol, child.props.fallback));
}

const container = { flexDirection: "row", alignItems: "center" } as const;

/** One row: an action, a navigation link, a choice, a value or a setting with its control. */
export function RowRoot({
  description,
  icon,
  iconFallback,
  iconTint,
  accessory,
  hint,
  variant = "default",
  size: sizeProp,
  disabled = false,
  styles,
  layout,
  children,
  ...control
}: ListRowProps) {
  const { tokens } = useTheme();
  const section = useContext(SectionContext);
  const size = sizeProp ?? section?.size ?? "md";
  const { secret, selected, role, interactive, onActivateWithOrigin } = useListRowControl({
    ...control,
    variant,
    disabled,
  });
  const inset = section?.inset ?? false;
  const { style } = usePartStyles(
    tokens,
    variant,
    size,
    { disabled, selected, interactive, inset },
    listRowStyles,
    styles ?? section?.rowStyles,
    "listRow",
  );
  const instance = useMemo(() => ({ style, size, variant }), [style, size, variant]);

  const childArray = Children.toArray(children);
  const trailing = childArray.filter(isInteractiveTrailing);
  const rest = childArray.filter((child) => !isInteractiveTrailing(child));
  const tileIcon = rest.length === 0 && icon !== undefined && hasRowIcon(icon, iconFallback) ? icon : undefined;
  const hasLeading = tileIcon !== undefined || rest.some(isLeadingElement);
  const shownAccessory = resolveAccessory(accessory, variant, selected);
  const row = style("row");
  const rowLayout = useMemo(() => ({ ...row.layout, ...layout }), [row.layout, layout]);

  return (
    <rowParts.Provider instance={instance}>
      <AgentScope id={control.itemKey}>
        <View layout={container}>
          <RowDivider hasLeading={hasLeading} />
          <Semantics
            role={role}
            label={secret ? undefined : spokenRowLabel(control.label, description)}
            value={secret ? undefined : control.detail}
            hint={hint}
            selected={variant === "choice" ? selected : undefined}
            disabled={disabled}
            onActivateWithOrigin={onActivateWithOrigin}
            pressLook="highlight"
            layout={rowLayout}
            style={row.style}
          >
            {rest.length > 0 ? (
              rest
            ) : (
              <>
                {tileIcon === undefined ? null : <Icon symbol={tileIcon} tint={iconTint} fallback={iconFallback} />}
                <Content>
                  <Title>{control.label}</Title>
                  {description === undefined ? null : <Description>{description}</Description>}
                </Content>
                {control.detail === undefined ? null : <Detail>{control.detail}</Detail>}
              </>
            )}
            {shownAccessory === "chevron" ? <Chevron /> : null}
            {shownAccessory === "checkmark" ? <Checkmark /> : null}
          </Semantics>
          {trailing}
        </View>
      </AgentScope>
    </rowParts.Provider>
  );
}
