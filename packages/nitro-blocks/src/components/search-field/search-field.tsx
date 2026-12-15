import { memo, useMemo, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { hasIcon, Icon } from "../../native/icon";
import { FieldChrome } from "../../native/editing/field-chrome";
import { fieldRow, type FieldSize } from "../../native/editing/field-styles";
import { LineEditorView } from "../../native/editing/line-editor";
import type { NativeLineOptions } from "../../native/editing/line-editor-options";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { textStyle, useTheme, type ResolvedThemeTokens } from "../../theme";
import { searchFieldPrimitive, type SearchFieldState } from "./primitive";
import { useSearchField, type SearchOptions } from "./use-search-field";

export type SearchFieldPart = (typeof searchFieldPrimitive.parts)[number];
export type SearchFieldVariant = "filled" | "glass";
export type SearchFieldSize = FieldSize;
type Styles = PartStyles<SearchFieldPart, SearchFieldVariant, SearchFieldSize, SearchFieldState>;
export type SearchFieldProps = SearchOptions & {
  variant?: SearchFieldVariant;
  size?: SearchFieldSize;
  styles?: Styles;
  children?: ReactNode;
};

const defaults: Styles = {
  root: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.xs } }),
  surface: ({ tokens, variant, size, state }) => {
    const base = fieldRow({ tokens, variant: "filled", size, state });
    const { background, ...glass } = base.style ?? {};
    return {
      layout: { ...base.layout, flex: 1 },
      style: variant === "glass" ? { ...glass, cornerRadius: tokens.control[size] / 2 } : { ...glass, background },
    };
  },
  icon: ({ tokens }) => ({
    layout: { paddingLeft: tokens.spacing.md, justifyContent: "center" },
    text: { color: tokens.colors.muted },
  }),
  input: ({ tokens, size }) => ({
    layout: { flex: 1, alignSelf: "stretch", paddingHorizontal: tokens.spacing.sm },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", tokens.colors.fieldForeground),
  }),
  clear: ({ tokens }) => ({
    layout: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
    text: { color: tokens.colors.muted, fontSize: 17 },
  }),
  cancel: ({ tokens, state }) => ({
    layout: { minHeight: 44, paddingHorizontal: tokens.spacing.xs, justifyContent: "center" },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "subheadline", tokens.colors.accent),
  }),
};

type Instance = {
  style: PartStyleResolver<SearchFieldPart>;
  tokens: ResolvedThemeTokens;
  variant: SearchFieldVariant;
  size: SearchFieldSize;
  state: SearchFieldState;
  clearLabel: string;
  cancelLabel?: string;
  options: NativeLineOptions;
} & Pick<ReturnType<typeof useSearchField>, "bind" | "edit" | "submit" | "setFocused" | "clearByTouch" | "cancelByTouch">;

const parts = createParts<SearchFieldPart, Instance>("SearchField");

export function useSearchFieldPart(props: PartProps<SearchFieldPart>, defaultPart: SearchFieldPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const Root = memo(function Root(props: SearchFieldProps) {
  const { tokens } = useTheme();
  const variant = props.variant ?? "filled";
  const size = props.size ?? "md";
  const { state, options, bind, edit, submit, setFocused, clearByTouch, cancelByTouch } = useSearchField(props);
  const { style, context } = usePartStyles<SearchFieldPart, SearchFieldVariant, SearchFieldSize, SearchFieldState>(
    tokens, variant, size, state, defaults, props.styles, "searchField",
  );
  const instance = useShallowStable({
    style, tokens, variant, size, state: context.state, clearLabel: props.clearLabel, cancelLabel: props.cancelLabel, options,
    bind, edit, submit, setFocused, clearByTouch, cancelByTouch,
  });
  const root = style("root");
  return (
    <parts.Provider instance={instance}>
      <Semantics role="group" layout={root.layout} style={root.style}>
        {props.children ?? <><Surface /><CancelButton /></>}
      </Semantics>
    </parts.Provider>
  );
});

const Surface = memo(function Surface({ children, ...props }: PartProps<SearchFieldPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "surface");
  const appearance = instance.style(part);
  const background = instance.variant === "glass" ? instance.tokens.colors.surfaceSecondary : undefined;
  const fallback = useMemo(() => background === undefined ? undefined : { background }, [background]);
  return (
    <FieldChrome appearance={appearance} size={instance.size} materialFallback={fallback} disabled={instance.state.disabled}>
      {children ?? defaultSurface}
    </FieldChrome>
  );
});

const Input = memo(function Input(props: PartProps<SearchFieldPart>) {
  const { instance, part } = parts.usePart(props, "input");
  const { options, bind, edit, submit, setFocused, tokens } = instance;
  return <LineEditorView options={options} appearance={instance.style(part)} placeholderColor={tokens.colors.fieldPlaceholder}
    bind={bind} edit={edit} submit={submit} setFocused={setFocused} search />;
});

const SearchIcon = memo(function SearchIcon({ children, ...props }: PartProps<SearchFieldPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "icon");
  const { layout, style, text } = instance.style(part);
  const color = text?.color ?? instance.tokens.colors.muted;
  return (
    <Semantics accessibilityHidden isUserInteractionEnabled={false} layout={layout} style={style}>
      {children ?? (hasIcon("magnifyingglass")
        ? <Icon symbol="magnifyingglass" size={17} color={color} />
        : <View layout={{ width: 17, height: 17 }}>
            <View layout={{ width: 12, height: 12, borderWidth: 1.5 }}
              style={{ borderColor: color, cornerRadius: 6 }} />
            <View layout={{ position: "absolute", bottom: 3, right: 0, width: 7, height: 2 }}
              style={{ background: color, rotate: 45, cornerRadius: 1 }} />
          </View>)}
    </Semantics>
  );
});

const ClearButton = memo(function ClearButton(props: PartProps<SearchFieldPart>) {
  const { instance, part } = parts.usePart(props, "clear");
  if (instance.state.empty || instance.state.disabled) return null;
  const { layout, style, text } = instance.style(part);
  const color = text?.color ?? instance.tokens.colors.muted;
  return (
    <Semantics role="button" label={instance.clearLabel} onActivate={instance.clearByTouch}
      layout={layout} style={style}>
      {hasIcon("xmark.circle.fill")
        ? <Icon symbol="xmark.circle.fill" color={color} size={text?.fontSize} />
        : <Text {...text}>{"×"}</Text>}
    </Semantics>
  );
});

const CancelButton = memo(function CancelButton(props: PartProps<SearchFieldPart>) {
  const { instance, part } = parts.usePart(props, "cancel");
  const { cancelLabel } = instance;
  if (!cancelLabel) return null;
  const { layout, style, text } = instance.style(part);
  return (
    <Semantics role="button" label={cancelLabel} disabled={instance.state.disabled}
      onActivate={instance.cancelByTouch} layout={layout} style={style}>
      <Text {...text}>{cancelLabel}</Text>
    </Semantics>
  );
});

const defaultSurface = <><SearchIcon /><Input /><ClearButton /></>;

export const SearchField = { Root, Surface, SearchIcon, Input, ClearButton, CancelButton };
