import { useState } from "react";
import { useNavigation, useRoute } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { hasIcon, Icon } from "nitro-blocks/icon";
import { ListGroup, type ListRowIconTint } from "nitro-blocks/list-row";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "./DemoPage";
import { symbolFallback } from "./symbols";

const strings = defineStrings({
  en: {
    opened: "Opened from a row with a single tap.",
    options: "Options",
    automatic: "Automatic",
    always: "Always",
    never: "Never",
    footer: "Choice rows pick one value and show a checkmark.",
    selected: "Selected: {value}",
    done: "Done",
  },
});

/** The screen a navigation row opens: what a disclosure chevron promises. */
export type DetailParams = { title: string; icon?: string; tint?: ListRowIconTint };

const options = ["automatic", "always", "never"] as const;

export function DetailScreen() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const navigation = useNavigation();
  const { params } = useRoute() as { params: DetailParams };
  const [choice, setChoice] = useState<(typeof options)[number]>("automatic");
  const tint = params.tint ?? "accent";
  const fallback = params.icon === undefined ? undefined : symbolFallback(params.icon);
  // No blank tile where Android has neither a kit glyph nor an app image for the symbol.
  const showsIcon = fallback !== undefined || (params.icon !== undefined && hasIcon(params.icon));
  return (
    <DemoPage>
      <View layout={{ alignItems: "center", gap: tokens.spacing.sm, paddingTop: tokens.spacing.lg }}>
        {params.icon !== undefined && showsIcon ? (
          <View
            layout={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}
            style={{ background: tokens.colors[tint], cornerRadius: 16, cornerCurve: "continuous" }}
          >
            <Icon symbol={params.icon} fallback={fallback} size={30} color={tokens.colors[`${tint}Foreground`]} />
          </View>
        ) : null}
        <Text {...textStyle(tokens, "title2")} fontWeight="bold">
          {params.title}
        </Text>
        <Text {...textStyle(tokens, "subheadline", tokens.colors.muted)}>{t.opened}</Text>
      </View>
      <ListGroup.Root header={t.options} footer={t.footer}>
        {options.map((key) => (
          <ListGroup.Item
            key={key}
            itemKey={key}
            label={t[key]}
            variant="choice"
            selected={choice === key}
            onSelect={() => setChoice(key)}
          />
        ))}
      </ListGroup.Root>
      <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
        {format(t.selected, { value: t[choice] })}
      </Text>
      <Button.Root label={t.done} variant="secondary" onPress={() => navigation.goBack()} />
    </DemoPage>
  );
}
