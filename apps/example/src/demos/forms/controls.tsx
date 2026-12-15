import { Text, View } from "nitro-ui-renderer";
import { Semantics } from "nitro-blocks/semantics";
import { textStyle, useTheme } from "nitro-blocks/theme";

export function FormAction({ label, onPress }: { label: string; onPress(): void }) {
  const { tokens } = useTheme();
  return (
    <Semantics role="button" label={label} onActivate={onPress}
      layout={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center",
        paddingHorizontal: tokens.spacing.md }}
      style={{ background: tokens.colors.accentSoft, cornerRadius: tokens.radius.control }}>
      <Text {...textStyle(tokens, "subheadline", tokens.colors.accentSoftForeground)}>{label}</Text>
    </Semantics>
  );
}

export function FormReadout({ children }: { children: string }) {
  const { tokens } = useTheme();
  return (
    <View layout={{ paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm }}
      style={{ background: tokens.colors.surfaceSecondary, cornerRadius: tokens.radius.field }}>
      <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{children}</Text>
    </View>
  );
}
