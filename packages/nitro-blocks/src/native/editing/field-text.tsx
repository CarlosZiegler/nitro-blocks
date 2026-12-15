import { Text } from "nitro-ui-renderer";
import type { NativePartStyle } from "../../parts";
import { Semantics } from "../semantics";

/**
 * Visible label, hint, error or counter text of a field.
 * The native editor already speaks it, so assistive technology skips this copy.
 */
export function FieldText({ part, children }: { part: NativePartStyle; children: string }) {
  return (
    <Semantics accessibilityHidden isUserInteractionEnabled={false} layout={part.layout} style={part.style}>
      <Text {...part.text}>{children}</Text>
    </Semantics>
  );
}
