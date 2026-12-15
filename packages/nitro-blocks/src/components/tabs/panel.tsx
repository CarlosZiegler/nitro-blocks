import type { ReactNode } from "react";
import { View } from "nitro-ui-renderer";
import { AgentScope } from "../../agent";
import { Semantics } from "../../native/semantics";
import type { PartProps } from "../../parts";
import { parts } from "./context";
import type { TabsPart } from "./styles";

export type TabPanelProps = PartProps<TabsPart> & { tab: string; children?: ReactNode };

const hidden = { height: 0, overflow: "hidden" } as const;

/**
 * The content of one tab. Every panel stays mounted so its state survives switching; inactive
 * panels collapse and leave the accessibility tree and the agent snapshot.
 */
export function Panel({ tab, children, ...props }: TabPanelProps) {
  const { instance, part } = parts.usePart(props, "panel");
  const active = instance.value === tab;
  const { layout, style } = instance.style(part);
  const name = instance.items.find((item) => item.key === tab)?.label ?? tab;
  return (
    <View layout={active ? layout : hidden} style={style}>
      <AgentScope id={`panel:${tab}`} discoverable={active}>
        <Semantics role="group" label={name} accessibilityHidden={!active}>
          {children}
        </Semantics>
      </AgentScope>
    </View>
  );
}
