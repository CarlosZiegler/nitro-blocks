import { View } from "nitro-ui-renderer";
import { Icon } from "nitro-blocks/icon";
import { Semantics } from "nitro-blocks/semantics";
import { Text } from "nitro-blocks/text";
import { useTheme } from "nitro-blocks/theme";
import { statusIcon, statusText } from "./presentation";
import type { useOtaUpdate } from "./provider";

export function UpdateHeading({
  update,
  title = statusText(update),
  description,
  overlay = false,
}: {
  update: ReturnType<typeof useOtaUpdate>;
  title?: string;
  description?: string;
  overlay?: boolean;
}) {
  const { colors, radius, spacing, text } = useTheme().tokens;
  const { symbol, tint } = statusIcon(update);
  const tileSize = spacing.xxxl;
  const rtl = update.direction === "rtl";
  const stacked = text.headline.fontSize > tileSize;
  return (
    <View
      layout={{
        flexDirection: stacked ? "column" : rtl ? "row-reverse" : "row",
        alignItems: stacked ? "stretch" : "flex-start",
        gap: stacked ? spacing.sm : spacing.md,
      }}
    >
      <Semantics
        accessibilityHidden
        isUserInteractionEnabled={false}
        layout={{
          width: tileSize,
          height: tileSize,
          alignSelf: stacked && rtl ? "flex-end" : undefined,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
        style={{
          background: colors[`${tint}Soft`],
          cornerRadius: radius.sm,
          cornerCurve: "continuous",
        }}
      >
        <Icon symbol={symbol} size={spacing.xl} color={colors[`${tint}SoftForeground`]} />
      </Semantics>
      <View layout={{ flexGrow: 1, flexShrink: 1, gap: spacing.xs, paddingVertical: spacing.xxs }}>
        <Text variant="headline" color={overlay ? "overlayForeground" : "foreground"} align="start" heading>
          {title}
        </Text>
        {description && <Text variant="subheadline" color="muted" align="start">{description}</Text>}
      </View>
    </View>
  );
}
