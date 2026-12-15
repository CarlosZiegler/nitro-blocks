import { useState } from "react";
import { useNavigation, type StackNavigationProp } from "nitro-ui-navigation";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  ListGroup,
  listRowPrimitive,
  type ListRowIconTint,
  type ListRowSize,
  type ListSectionVariant,
} from "nitro-blocks/list-row";
import { textStyle, useTheme } from "nitro-blocks/theme";
import type { CatalogRoutes } from "../App";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { defineStrings, format, useStrings } from "../i18n";
import { symbolFallback } from "../shell/symbols";

const strings = defineStrings({
  en: {
    example: "Example",
    settingsNote: "The Settings screen of a phone. Tap a row with a chevron: it opens its screen.",
    connectivity: "Connectivity",
    wifi: "Wi-Fi",
    wifiValue: "Home",
    bluetooth: "Bluetooth",
    on: "On",
    cellular: "Cellular",
    notifications: "Notifications",
    focus: "Focus",
    screenTime: "Screen Time",
    footer: "Rows keep a 44 pt target. Screen readers hear the title and description as the name, then the value.",
    opened: "Last action: {row}",
    none: "none",
    controlled: "Controlled",
    choiceNote: "Choice rows show a checkmark on the selected one; the value lives in this screen's state.",
    textSize: "Text size",
    small: "Small",
    medium: "Medium",
    large: "Large",
    selected: "Selected: {value}",
    composition: "Composition",
    compositionNote: "Accessories: a chevron, a checkmark, a value, a second line or a control.",
    chevron: "Chevron",
    checkmark: "Checkmark",
    value: "Value",
    valueText: "42",
    control: "Control",
    connect: "Connect",
    description: "With a description",
    descriptionText: "A second line in the muted color",
    variants: "Variants",
    variantsNote: "Default, secondary, tertiary and transparent sections, each with a danger row.",
    default: "Default",
    secondary: "Secondary",
    tertiary: "Tertiary",
    transparent: "Transparent",
    danger: "Sign out",
    signedOut: "Signed out",
    sizes: "Sizes",
    sizeRow: "Size {size}",
    states: "States",
    statesNote: "A disabled row and a disabled choice dim and ignore touch.",
    disabledRow: "Unavailable",
    disabledHint: "Requires an account",
    controller: "Controller",
    controllerNote: "The api presses the row through the same path as touch and the agent.",
    pressFromApi: "Press from api",
    refresh: "Pull to refresh",
    refreshNote: "A recycled List of rows with the native refresh gesture and a button that does the same.",
    refreshRow: "Recent transfers",
    lastSource: "Last press: {source}",
  },
});

const sectionVariants: readonly ListSectionVariant[] = ["default", "secondary", "tertiary", "transparent"];
const sizes: readonly ListRowSize[] = ["sm", "md", "lg"];
const textSizes = ["small", "medium", "large"] as const;

export default function ListRowDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [opened, setOpened] = useState<string>(t.none);
  const [textSize, setTextSize] = useState<(typeof textSizes)[number]>("medium");
  const [source, setSource] = useState<string>(t.none);
  const [checked, setChecked] = useState(true);
  const [api] = useState(() => listRowPrimitive.createApi());
  const navigation = useNavigation<StackNavigationProp<CatalogRoutes>>();
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const open = (row: string) => () => setOpened(row);
  // A disclosure chevron promises a screen: these rows push one.
  const push = (title: string, icon?: string, tint?: ListRowIconTint) => () => {
    setOpened(title);
    navigation.navigate("Detail", { title, icon, tint });
  };
  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.settingsNote}>
        <ListGroup.Root header={t.connectivity} footer={t.footer}>
          <ListGroup.Item itemKey="wifi" label={t.wifi} detail={t.wifiValue} icon="wifi" iconFallback={symbolFallback("wifi")} accessory="chevron" onPress={push(t.wifi, "wifi")} />
          <ListGroup.Item itemKey="bluetooth" label={t.bluetooth} detail={t.on} icon="antenna.radiowaves.left.and.right" iconFallback={symbolFallback("antenna.radiowaves.left.and.right")} accessory="chevron" onPress={push(t.bluetooth, "antenna.radiowaves.left.and.right")} />
          <ListGroup.Item itemKey="cellular" label={t.cellular} icon="cellularbars" iconFallback={symbolFallback("cellularbars")} iconTint="success" accessory="chevron" onPress={push(t.cellular, "cellularbars", "success")} />
        </ListGroup.Root>
        <ListGroup.Root>
          <ListGroup.Item itemKey="notifications" label={t.notifications} icon="bell.badge.fill" iconTint="danger" accessory="chevron" onPress={push(t.notifications, "bell.badge.fill", "danger")} />
          <ListGroup.Item itemKey="focus" label={t.focus} icon="moon.fill" iconFallback={symbolFallback("moon.fill")} iconTint="accent" accessory="chevron" onPress={push(t.focus, "moon.fill")} />
          <ListGroup.Item itemKey="screen-time" label={t.screenTime} icon="hourglass" iconFallback={symbolFallback("hourglass")} iconTint="warning" accessory="chevron" onPress={push(t.screenTime, "hourglass", "warning")} />
        </ListGroup.Root>
        <Text {...note}>{format(t.opened, { row: opened })}</Text>
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote}>
        {sectionVariants.map((variant) => (
          <ListGroup.Root key={variant} variant={variant} header={t[variant]}>
            <ListGroup.Item itemKey={`${variant}-row`} label={t.wifi} detail={t.wifiValue} icon="wifi" iconFallback={symbolFallback("wifi")} accessory="chevron" onPress={push(t.wifi, "wifi")} />
            <ListGroup.Item itemKey={`${variant}-danger`} label={t.danger} variant="danger" onPress={open(t.signedOut)} />
          </ListGroup.Root>
        ))}
        <Text {...note}>{format(t.opened, { row: opened })}</Text>
      </DemoSection>
      <DemoSection title={t.sizes}>
        <ListGroup.Root>
          {sizes.map((size) => (
            <ListGroup.Item
              key={size}
              itemKey={`size-${size}`}
              size={size}
              label={format(t.sizeRow, { size })}
              icon="textformat.size"
              iconFallback={symbolFallback("textformat.size")}
              accessory="chevron"
              onPress={push(format(t.sizeRow, { size }), "textformat.size")}
            />
          ))}
        </ListGroup.Root>
      </DemoSection>
      <DemoSection title={t.composition} description={t.compositionNote}>
        <ListGroup.Root>
          <ListGroup.Item itemKey="chevron" label={t.chevron} accessory="chevron" onPress={push(t.chevron)} />
          <ListGroup.Item itemKey="checkmark" label={t.checkmark} selected={checked} onPress={() => setChecked((value) => !value)} accessory={checked ? "checkmark" : "none"} />
          <ListGroup.Item itemKey="value" label={t.value} detail={t.valueText} />
          <ListGroup.Item itemKey="described" label={t.description} description={t.descriptionText} icon="text.alignleft" iconFallback={symbolFallback("text.alignleft")} iconTint="default" />
          <ListGroup.Item itemKey="control" label={t.control}>
            <ListGroup.Icon symbol="link" tint="success" fallback={symbolFallback("link")} />
            <ListGroup.Content>
              <ListGroup.Title>{t.control}</ListGroup.Title>
            </ListGroup.Content>
            <ListGroup.Trailing>
              <Button.Root label={t.connect} onPress={open(t.connect)} />
            </ListGroup.Trailing>
          </ListGroup.Item>
        </ListGroup.Root>
        <Text {...note}>{format(t.opened, { row: opened })}</Text>
      </DemoSection>
      <DemoSection title={t.refresh} description={t.refreshNote}>
        <ListGroup.Root>
          <ListGroup.Item
            itemKey="refresh"
            label={t.refreshRow}
            icon="arrow.clockwise"
            accessory="chevron"
            onPress={() => navigation.navigate("Refresh", { title: t.refreshRow })}
          />
        </ListGroup.Root>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote}>
        <ListGroup.Root>
          <ListGroup.Item itemKey="disabled" label={t.disabledRow} description={t.disabledHint} icon="lock.fill" iconTint="default" accessory="chevron" disabled onPress={open(t.disabledRow)} />
          <ListGroup.Item itemKey="disabled-choice" label={t.large} variant="choice" selected disabled onSelect={() => {}} />
        </ListGroup.Root>
      </DemoSection>
      <DemoSection title={t.controlled} description={t.choiceNote}>
        <ListGroup.Root header={t.textSize}>
          {textSizes.map((key) => (
            <ListGroup.Item
              key={key}
              itemKey={key}
              label={t[key]}
              variant="choice"
              selected={textSize === key}
              onSelect={() => setTextSize(key)}
            />
          ))}
        </ListGroup.Root>
        <Text {...note}>{format(t.selected, { value: t[textSize] })}</Text>
      </DemoSection>
      <DemoSection title={t.controller} description={t.controllerNote}>
        <ListGroup.Root>
          <ListGroup.Item itemKey="api" label={t.wifi} icon="wifi" iconFallback={symbolFallback("wifi")} api={api} onPress={(details) => setSource(details.source)} />
        </ListGroup.Root>
        <Button.Root label={t.pressFromApi} onPress={() => {
            api.current?.press();
          }} />
        <Text {...note}>{format(t.lastSource, { source })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
