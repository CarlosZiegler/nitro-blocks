import { memo, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { processColor, ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import type { View as HybridView } from "nitro-ui-renderer/hybrids";
import { useStableCallback } from "../../core";
import { impact } from "../../native/actions/haptics";
import { BusyIndicatorHost } from "../../native/actions/busy-indicator";
import { FieldChrome } from "../../native/editing/field-chrome";
import {
  descriptionStyle, errorStyle, fieldRow, fieldStack, labelStyle, type FieldSize, type FieldVariant,
} from "../../native/editing/field-styles";
import { FieldText } from "../../native/editing/field-text";
import { LineEditorView } from "../../native/editing/line-editor";
import { hasIcon, Icon } from "../../native/icon";
import { FloatingPanelHost, floatingMotion, type FloatingGeometry } from "../../native/presentation/floating-panel";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { textStyle, useTheme, type ResolvedThemeTokens } from "../../theme";
import { Chip } from "../chip";
import {
  autocompletePrimitive,
  groupSuggestions,
  highlightSegments,
  type AutocompleteItem,
  type AutocompleteState,
  type HighlightSegment,
} from "./primitive";
import { useAutocomplete, type AutocompleteMultipleProps, type AutocompleteOptions, type AutocompleteSingleProps } from "./use-autocomplete";

export type AutocompletePart = (typeof autocompletePrimitive.parts)[number];
export type AutocompleteVariant = FieldVariant;
export type AutocompleteSize = FieldSize;
export type AutocompleteStyles = PartStyles<AutocompletePart, AutocompleteVariant, AutocompleteSize, AutocompleteState>;

type Appearance = {
  variant?: AutocompleteVariant;
  size?: AutocompleteSize;
  /** The preferred side of the field for the list. It flips when the other side has more room. */
  placement?: "top" | "bottom";
  /** The tallest the list grows, in points. Defaults to 320. */
  maxListHeight?: number;
  styles?: AutocompleteStyles;
  /** Draws a custom row for a suggestion. */
  renderItem?(item: AutocompleteItem, state: { selected: boolean; query: string }): ReactNode;
};

export type AutocompleteProps =
  | (AutocompleteSingleProps & Appearance)
  | (AutocompleteMultipleProps & Appearance);

type Instance = {
  props: AutocompleteProps;
  model: ReturnType<typeof useAutocomplete>;
  style: PartStyleResolver<AutocompletePart>;
  tokens: ResolvedThemeTokens;
  size: AutocompleteSize;
  state: AutocompleteState;
};

const parts = createParts<AutocompletePart, Instance>("Autocomplete");

const defaults: AutocompleteStyles = {
  root: fieldStack,
  label: labelStyle,
  field: ({ tokens, variant, size, state }) => {
    const row = fieldRow({ tokens, variant, size, state });
    return {
      ...row,
      layout: {
        ...row.layout,
        flexWrap: state.multiple ? "wrap" : "nowrap",
        paddingLeft: state.multiple ? tokens.spacing.xs : 0,
        rowGap: tokens.spacing.xxs,
      },
    };
  },
  tags: ({ tokens }) => ({ layout: { flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.xs, paddingVertical: tokens.spacing.xs } }),
  tag: () => ({}),
  input: ({ tokens, size, state }) => ({
    layout: { flex: 1, minWidth: state.multiple ? 96 : undefined, alignSelf: "stretch", paddingHorizontal: tokens.spacing.md, minHeight: 44 },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", tokens.colors.fieldForeground),
  }),
  clear: ({ tokens }) => ({
    layout: { width: 44, minHeight: 44, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
    text: { color: tokens.colors.muted, fontSize: 17 },
  }),
  hint: descriptionStyle,
  error: errorStyle,
  list: ({ tokens }) => ({ layout: { paddingVertical: tokens.spacing.xs } }),
  section: () => ({}),
  sectionTitle: ({ tokens }) => ({
    layout: { paddingHorizontal: tokens.spacing.md, paddingTop: tokens.spacing.sm, paddingBottom: tokens.spacing.xxs },
    text: { ...textStyle(tokens, "caption1", tokens.colors.muted), fontWeight: "semibold" },
  }),
  item: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm, minHeight: 44, paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.xs },
  }),
  itemLabel: ({ tokens }) => ({ text: { ...textStyle(tokens, "body", tokens.colors.overlayForeground), numberOfLines: 1 } }),
  itemMatch: ({ tokens }) => ({ text: { ...textStyle(tokens, "body", tokens.colors.overlayForeground), fontWeight: "semibold", numberOfLines: 1 } }),
  itemDescription: ({ tokens }) => ({ text: { ...textStyle(tokens, "footnote", tokens.colors.muted), numberOfLines: 1 } }),
  status: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm, minHeight: 44, paddingHorizontal: tokens.spacing.md },
    text: textStyle(tokens, "subheadline", tokens.colors.muted),
  }),
  retry: ({ tokens }) => ({
    layout: { minHeight: 44, paddingHorizontal: tokens.spacing.md, justifyContent: "center" },
    text: { ...textStyle(tokens, "subheadline", tokens.colors.link), fontWeight: "semibold" },
  }),
};

export function useAutocompletePart(props: PartProps<AutocompletePart>, defaultPart: AutocompletePart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: AutocompleteProps & { children?: ReactNode }) {
  const { tokens } = useTheme();
  const model = useAutocomplete(props as AutocompleteOptions);
  const size = props.size ?? "md";
  const { editor, results, open, keys } = model;
  const state: AutocompleteState = {
    ...editor.state,
    empty: editor.state.empty && keys.length === 0,
    open: open && results.status !== "idle",
    status: results.status,
    multiple: model.multiple,
  };
  const { style, context } = usePartStyles<AutocompletePart, AutocompleteVariant, AutocompleteSize, AutocompleteState>(
    tokens, props.variant ?? "outline", size, state, defaults, props.styles,
  );
  const instance = useShallowStable({ props: useShallowStable(props), model, style, tokens, size, state: context.state });
  const root = style("root");
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            <Label />
            <Field />
            <Hint />
            <ErrorText />
          </>
        )}
      </View>
    </parts.Provider>
  );
}

type TextPartProps = PartProps<AutocompletePart> & { children?: string };

function FieldPartText({ name, children, ...props }: TextPartProps & { name: "label" | "hint" | "error" }) {
  const { instance, part } = parts.usePart(props, name);
  const content = children ?? instance.props[name];
  return content ? <FieldText part={instance.style(part)}>{content}</FieldText> : null;
}

const Label = memo(function Label(props: TextPartProps) { return <FieldPartText {...props} name="label" />; });
const Hint = memo(function Hint(props: TextPartProps) { return <FieldPartText {...props} name="hint" />; });
const ErrorText = memo(function ErrorText(props: TextPartProps) { return <FieldPartText {...props} name="error" />; });

/** The field: chips (multiple selection), the editor and the clear button, with the list below or above. */
const Field = memo(function Field({ children, ...props }: PartProps<AutocompletePart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "field");
  const { model, tokens, size, state } = instance;
  const appearance = instance.style(part);
  const input = instance.style("input");
  const [anchor, setAnchor] = useState<HybridView | undefined>();
  const bindAnchor = useStableCallback((view: HybridView | null) => setAnchor(view ?? undefined));
  const { options, bind, edit, submit, setFocused } = model.editor;
  return (
    <View ref={bindAnchor}>
      <FieldChrome appearance={appearance} size={size}>
        {children ?? (
          <>
            {model.multiple && model.keys.length > 0 && <Tags />}
            <LineEditorView options={options} appearance={input} placeholderColor={tokens.colors.fieldPlaceholder}
              bind={bind} edit={edit} submit={submit} setFocused={setFocused} />
            {!state.empty && !state.disabled && <Clear />}
          </>
        )}
      </FieldChrome>
      <List anchor={anchor} />
    </View>
  );
});

const Tags = memo(function Tags(props: PartProps<AutocompletePart>) {
  const { instance, part } = parts.usePart(props, "tags");
  const { model } = instance;
  const { layout, style } = instance.style(part);
  const removeLabel = instance.props.multiple ? instance.props.removeLabel : undefined;
  return (
    <>
      {model.keys.map((key) => (
        <View key={key} layout={layout} style={style}>
          <Tag value={key} label={model.labelOf(key)} removeLabel={removeLabel?.(model.labelOf(key))} />
        </View>
      ))}
    </>
  );
});

function Tag({ value, label, removeLabel, ...props }: PartProps<AutocompletePart> & { value: string; label: string; removeLabel?: string }) {
  const { instance } = parts.usePart(props, "tag");
  const remove = useStableCallback(() => { instance.model.remove(value, "user"); });
  return (
    <Chip.Root
      label={label}
      size="sm"
      variant="soft"
      color="accent"
      disabled={instance.state.disabled}
      removeLabel={removeLabel}
      onRemove={remove}
    />
  );
}

const Clear = memo(function Clear(props: PartProps<AutocompletePart>) {
  const { instance, part } = parts.usePart(props, "clear");
  const { layout, style, text } = instance.style(part);
  const color = text?.color ?? instance.tokens.colors.muted;
  const clear = useStableCallback(() => {
    const status = instance.model.clear("user");
    if (status === "accepted" || status === "requested") impact("light");
  });
  return (
    <Semantics role="button" label={instance.props.clearLabel} onActivate={clear} layout={layout} style={style}>
      {hasIcon("xmark.circle.fill")
        ? <Icon symbol="xmark.circle.fill" color={color} size={text?.fontSize} />
        : <Text {...text}>{"×"}</Text>}
    </Semantics>
  );
});

/** Move spaces at the end of a run to the start of the next, where every platform measures them. */
function measurableRuns(segments: HighlightSegment[]): HighlightSegment[] {
  const runs = segments.map((segment) => ({ ...segment }));
  for (let index = 0; index < runs.length - 1; index += 1) {
    const run = runs[index]!;
    const trailing = /\s+$/.exec(run.text)?.[0];
    if (!trailing || trailing.length === run.text.length) continue;
    run.text = run.text.slice(0, -trailing.length);
    runs[index + 1]!.text = trailing + runs[index + 1]!.text;
  }
  return runs;
}

/** The suggestion list in a floating layer beside the field, above the keyboard. */
const List = memo(function List({ anchor }: { anchor: HybridView | undefined }) {
  const { instance } = parts.usePart({}, "list");
  const theme = useTheme();
  const { tokens } = theme;
  const { model, props, state } = instance;
  const { results } = model;
  const [geometry, setGeometry] = useState<FloatingGeometry | undefined>();
  const showing = state.open && !!anchor;
  useLayoutEffect(() => { if (!showing) setGeometry(undefined); }, [showing]);
  const onGeometry = useStableCallback((next: FloatingGeometry) => setGeometry(next));
  const onDismiss = useStableCallback((why: string) => {
    model.setOpen(false, why === "escape" ? "escape" : "overlay", "user");
  });
  const width = geometry?.anchorWidth ?? anchor?.getFrame().width ?? 0;
  const tallest = props.maxListHeight ?? 320;
  const maxHeight = geometry ? Math.max(88, Math.min(tallest, geometry.available)) : tallest;
  const list = instance.style("list");
  const sections = useMemo(() => groupSuggestions(results.items), [results.items]);
  // Give the list a bounded space to measure its rows, even inside another scroll view.
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{ position: "absolute", left: 0, top: 0, width, height: maxHeight }}
    >
      <FloatingPanelHost
        open={showing}
        ready={geometry !== undefined && width > 0}
        anchor={anchor}
        placement={props.placement ?? "bottom"}
        offset={tokens.spacing.xs}
        fillColor={processColor(tokens.colors.overlay)}
        strokeColor={processColor(tokens.colors.border)}
        bubbleRadius={tokens.radius.md}
        shadow
        interactive
        dismissOnOutsidePress
        label={props.label}
        motion={floatingMotion(tokens, theme.reducedMotion, "list")}
        onGeometry={onGeometry}
        onDismiss={onDismiss}
        layout={{ position: "absolute", left: 0, top: 0, width, maxHeight }}
        style={{ cornerRadius: tokens.radius.md }}
      >
        <ScrollView layout={{ flex: 0, flexShrink: 1 }} contentInsetAdjustmentBehavior="never">
          <ScrollViewContent layout={list.layout}>
            {results.status === "loading" && <Status kind="loading" />}
            {results.status === "empty" && <Status kind="empty" />}
            {results.status === "error" && <Status kind="error" />}
            {sections.map((section, index) => (
              <Section key={section.title ?? `untitled-${index}`} title={section.title}>
                {section.items.map((item) => <Item key={item.key} item={item} />)}
              </Section>
            ))}
          </ScrollViewContent>
        </ScrollView>
      </FloatingPanelHost>
    </View>
  );
});

function Section({ title, children, ...props }: PartProps<AutocompletePart> & { title?: string; children?: ReactNode }) {
  const { layout, style } = useAutocompletePart(props, "section");
  const heading = useAutocompletePart({}, "sectionTitle");
  return (
    <View layout={layout} style={style}>
      {title && (
        <Semantics role="text" heading label={title} layout={heading.layout} style={heading.style}>
          <Text {...heading.text}>{title}</Text>
        </Semantics>
      )}
      {children}
    </View>
  );
}

const Item = memo(function Item({ item, ...props }: PartProps<AutocompletePart> & { item: AutocompleteItem }) {
  const { instance, part } = parts.usePart(props, "item");
  const { model, tokens } = instance;
  const query = model.results.query;
  const selected = model.keys.includes(item.key);
  const disabled = instance.state.disabled || !!item.disabled;
  const { layout, style } = instance.style(part);
  const label = instance.style("itemLabel");
  const match = instance.style("itemMatch");
  const description = instance.style("itemDescription");
  const choose = useStableCallback(() => { model.select(item.key, "user"); });
  const runs = useMemo(() => measurableRuns(highlightSegments(item.label, query)), [item.label, query]);
  return (
    <Semantics
      role="button"
      label={item.label}
      value={item.description}
      selected={selected}
      disabled={disabled}
      onActivate={choose}
      layout={layout}
      style={{ ...style, opacity: disabled ? tokens.opacity.disabled : 1 }}
    >
      {instance.props.renderItem?.(item, { selected, query }) ?? (
        <>
          {item.icon && (
            <View isUserInteractionEnabled={false} layout={{ width: 22, alignItems: "center" }}>
              <Icon symbol={item.icon} size={18} color={tokens.colors.muted} />
            </View>
          )}
          <View isUserInteractionEnabled={false} layout={{ flex: 1, gap: 2 }}>
            <View layout={{ flexDirection: "row" }}>
              {runs.map((run, index) => (
                <Text key={`${index}:${run.text}`} {...(run.match ? match.text : label.text)}
                  layout={index === runs.length - 1 ? { flexShrink: 1 } : undefined}>
                  {run.text}
                </Text>
              ))}
            </View>
            {item.description && <Text {...description.text}>{item.description}</Text>}
          </View>
          {selected && (
            <View isUserInteractionEnabled={false} layout={{ width: 22, alignItems: "center" }}>
              <Icon symbol="checkmark" size={16} color={tokens.colors.accent} />
            </View>
          )}
        </>
      )}
    </Semantics>
  );
});

function Status({ kind, ...props }: PartProps<AutocompletePart> & { kind: "loading" | "empty" | "error" }) {
  const { instance, part } = parts.usePart(props, "status");
  const { layout, style, text } = instance.style(part);
  const retry = instance.style("retry");
  const { props: options, tokens, model } = instance;
  const message = kind === "loading" ? options.loadingLabel : kind === "empty" ? options.emptyLabel : options.errorLabel;
  const runRetry = useStableCallback(() => { model.retry(); });
  const theme = useTheme();
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Semantics role="text" label={message} layout={layout} style={style}>
        {kind === "loading" && (
          <BusyIndicatorHost diameter={16} color={tokens.colors.muted} animating={!theme.reducedMotion} />
        )}
        <Text {...text} {...(kind === "error" && { color: tokens.colors.danger })}>{message}</Text>
      </Semantics>
      {kind === "error" && options.retryLabel && (
        <Semantics role="button" label={options.retryLabel} onActivate={runRetry} layout={retry.layout} style={retry.style}>
          <Text {...retry.text}>{options.retryLabel}</Text>
        </Semantics>
      )}
    </View>
  );
}

export const Autocomplete = { Root, Label, Field, Hint, Error: ErrorText };
