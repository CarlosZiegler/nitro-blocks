import { Text } from "nitro-ui-renderer";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { DemoPage } from "./DemoPage";
import { DemoSection } from "./DemoSection";

/** Shown until a family's examples land. */
export function PendingDemo({ name }: { name: string }) {
  const { tokens } = useTheme();
  return (
    <DemoPage>
      <DemoSection title={name}>
        <Text {...textStyle(tokens, "body", tokens.colors.muted)}>
          {"Examples are on the way."}
        </Text>
      </DemoSection>
    </DemoPage>
  );
}
