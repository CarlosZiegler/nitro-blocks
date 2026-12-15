import { memo, useEffect, useRef } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useAgentControl } from "../../agent";
import { errorStyle } from "../../native/editing/field-styles";
import { announce, Semantics } from "../../native/semantics";
import { createParts, usePartStyles, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { fieldErrorAnnouncement, fieldErrorPrimitive, type FieldErrorState } from "./primitive";

export type FieldErrorPart = (typeof fieldErrorPrimitive.parts)[number];
export type FieldErrorVariant = "default";
export type FieldErrorSize = "md";
type Styles = PartStyles<FieldErrorPart, FieldErrorVariant, FieldErrorSize, FieldErrorState>;
export type FieldErrorProps = {
  children?: string;
  /** Speak new messages as soon as they appear. Defaults to true. */
  announce?: boolean;
  styles?: Styles;
  agentId?: string;
};
const defaults: Styles = { text: errorStyle };

const parts = createParts<FieldErrorPart, PartStyleResolver<FieldErrorPart>>("FieldError");

export function useFieldErrorPart(props: PartProps<FieldErrorPart>, defaultPart: FieldErrorPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance(part);
}

const Alert = memo(function Alert({ message, shouldAnnounce, style, agentId }: {
  message: string;
  shouldAnnounce: boolean;
  style: PartStyleResolver<FieldErrorPart>;
  agentId?: string;
}) {
  const previous = useRef<string>(undefined);
  useEffect(() => {
    const next = fieldErrorAnnouncement(previous.current, message);
    previous.current = message;
    if (shouldAnnounce && next) announce(next);
  }, [message, shouldAnnounce]);
  useAgentControl(agentId, { component: "FieldError", role: "alert", name: message, text: message });
  const root = style("root");
  return (
    <parts.Provider instance={style}>
      <Semantics role="alert" label={message} layout={root.layout} style={root.style}>
        <AlertText>{message}</AlertText>
      </Semantics>
    </parts.Provider>
  );
});

const AlertText = memo(function AlertText({ children }: { children: string }) {
  const { layout, style, text } = useFieldErrorPart({}, "text");
  return <View layout={layout} style={style}><Text {...text}>{children}</Text></View>;
});

const Root = memo(function Root(props: FieldErrorProps) {
  const { tokens } = useTheme();
  const { style } = usePartStyles<FieldErrorPart, FieldErrorVariant, FieldErrorSize, FieldErrorState>(
    tokens, "default", "md", { visible: Boolean(props.children) }, defaults, props.styles, "fieldError",
  );
  return props.children ? (
    <Alert message={props.children} shouldAnnounce={props.announce ?? true} style={style} agentId={props.agentId} />
  ) : null;
});

export const FieldError = { Root };
