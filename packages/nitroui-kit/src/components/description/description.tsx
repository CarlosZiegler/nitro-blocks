import { memo, useContext } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import { FieldAssociationContext } from "../../native/editing/field-association";
import { descriptionStyle } from "../../native/editing/field-styles";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { descriptionPrimitive, type DescriptionState } from "./primitive";

export type DescriptionPart = (typeof descriptionPrimitive.parts)[number];
export type DescriptionVariant = "default";
export type DescriptionSize = "md";
type Styles = PartStyles<DescriptionPart, DescriptionVariant, DescriptionSize, DescriptionState>;
export type DescriptionProps = {
  children?: string;
  disabled?: boolean;
  styles?: Styles;
  agentId?: string;
};
const defaults: Styles = { text: descriptionStyle };

const parts = createParts<DescriptionPart, PartStyleResolver<DescriptionPart>>("Description");

export function useDescriptionPart(props: PartProps<DescriptionPart>, defaultPart: DescriptionPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance(part);
}

const Root = memo(function Root(props: DescriptionProps) {
  const association = useContext(FieldAssociationContext);
  const message = props.children ?? association?.hint;
  const { tokens } = useTheme();
  const { style } = usePartStyles<DescriptionPart, DescriptionVariant, DescriptionSize, DescriptionState>(
    tokens, "default", "md", { disabled: props.disabled ?? false }, defaults, props.styles, "description",
  );
  if (!message) return null;
  const root = style("root");
  return (
    <parts.Provider instance={style}>
      <Semantics role="text" label={message} disabled={props.disabled} accessibilityHidden={association?.hint === message}
        layout={root.layout} style={root.style}>
        <DescriptionText agentId={props.agentId} disabled={props.disabled}>{message}</DescriptionText>
      </Semantics>
    </parts.Provider>
  );
});

const DescriptionText = memo(function DescriptionText({ children, agentId, disabled }: { children: string; agentId?: string; disabled?: boolean }) {
  const { layout, style, text } = useDescriptionPart({}, "text");
  useAgentControl(agentId, { component: "Description", role: "text", name: children, text: children, state: { disabled } });
  return <View layout={layout} style={style}><Text {...text}>{children}</Text></View>;
});

export const Description = { Root };
