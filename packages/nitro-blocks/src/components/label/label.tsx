import { memo, useContext, useMemo, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import { FieldAssociationContext, type FieldAssociation } from "../../native/editing/field-association";
import { labelStyle } from "../../native/editing/field-styles";
import { useShownText, useSpokenText, type ShowText } from "../../native/editing/use-text-editor";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { labelName, labelPrimitive, type LabelState } from "./primitive";

export type LabelPart = (typeof labelPrimitive.parts)[number];
export type LabelVariant = "default";
export type LabelSize = "md";
type Styles = PartStyles<LabelPart, LabelVariant, LabelSize, LabelState>;
export type LabelProps = Partial<LabelState> & {
  text?: string;
  children?: ReactNode;
  styles?: Styles;
  agentId?: string;
};

const defaults: Styles = {
  root: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "baseline", gap: tokens.spacing.xxs } }),
  text: (context) => ({ ...labelStyle(context), layout: { flexShrink: 1 } }),
  indicator: (context) => {
    const indicator = labelStyle(context);
    return { ...indicator, text: { ...indicator.text, color: context.tokens.colors.danger } };
  },
};

const parts = createParts<LabelPart, {
  style: PartStyleResolver<LabelPart>;
  text: string;
  required: boolean;
  show: ShowText;
}>("Label");

export function useLabelPart(props: PartProps<LabelPart>, defaultPart: LabelPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

export type LabelScopeProps = {
  label: string;
  description?: string;
  children: (field: FieldAssociation) => ReactNode;
};

function Scope({ label, description, children }: LabelScopeProps) {
  const field = useMemo(() => ({ label, hint: description }), [label, description]);
  return <FieldAssociationContext.Provider value={field}>{children(field)}</FieldAssociationContext.Provider>;
}

const Root = memo(function Root({ text, children, required = false, disabled = false, invalid = false, styles, agentId }: LabelProps) {
  const association = useContext(FieldAssociationContext);
  const rootText = text ?? (typeof children === "string" ? children : undefined);
  const { show, shownLabel } = useSpokenText({});
  const { name, hidden } = labelName(rootText, shownLabel, association?.label);
  const fallbackText = rootText ?? association?.label ?? "";
  const { tokens } = useTheme();
  const { style } = usePartStyles<LabelPart, LabelVariant, LabelSize, LabelState>(
    tokens, "default", "md", { required, disabled, invalid }, defaults, styles, "label",
  );
  const instance = useMemo(() => ({ style, text: fallbackText, required, show }), [style, fallbackText, required, show]);
  if (!name && (children == null || typeof children === "string")) return null;
  const content = typeof children === "string" ? undefined : children;
  const root = style("root");
  return (
    <parts.Provider instance={instance}>
      <Semantics role="text" label={name || undefined} disabled={disabled} accessibilityHidden={hidden}
        layout={root.layout} style={root.style}>
        {content ?? <><LabelText /><Indicator /></>}
      </Semantics>
      {name ? <LabelAgent agentId={agentId} name={name} disabled={disabled} /> : null}
    </parts.Provider>
  );
});

const LabelAgent = memo(function LabelAgent({ agentId, name, disabled }: { agentId?: string; name: string; disabled: boolean }) {
  useAgentControl(agentId, { component: "Label", role: "text", name, state: { disabled } });
  return null;
});

type TextPartProps = PartProps<LabelPart> & { children?: string };

const LabelText = memo(function LabelText({ children, ...props }: TextPartProps) {
  const { instance, part } = parts.usePart(props, "text");
  useShownText(instance.show, "label", children);
  const { layout, style, text } = instance.style(part);
  return <View layout={layout} style={style}><Text {...text}>{children ?? instance.text}</Text></View>;
});

const Indicator = memo(function Indicator({ children = "*", ...props }: TextPartProps) {
  const { instance, part } = parts.usePart(props, "indicator");
  if (!instance.required) return null;
  const { layout, style, text } = instance.style(part);
  return <Semantics accessibilityHidden layout={layout} style={style}><Text {...text}>{children}</Text></Semantics>;
});

export const Label = { Root, Text: LabelText, Indicator, Scope };
