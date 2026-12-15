import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Slider, sliderPrimitive } from "nitro-blocks/slider";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "Notification volume in 5% steps, committed once per drag.",
    volume: "Notification volume",
    variants: "Variants",
    variantsDescription: "Stepped snaps to its step, as the volume above. Continuous moves freely.",
    brightness: "Display brightness",
    percent: "{value}%",
    committedReadout: "Last committed volume: {value}%",
    sizesTitle: "Sizes",
    small: "Small track",
    large: "Large track",
    statesTitle: "States",
    statesDescription: "Disabled at a hardware limit.",
    locked: "Hardware limit",
    controlledTitle: "Controlled",
    zoom: "Preview zoom",
    zoomValue: "{value}x",
    controlledReadout: "Live: {live}x  ·  Committed: {committed}x",
    controllerTitle: "Controller",
    balance: "Audio gain",
    decAction: "-10",
    incAction: "+10",
    resetAction: "Reset to 50",
  },
});

export default function SliderDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [committedVolume, setCommittedVolume] = useState(40);
  const [zoom, setZoom] = useState(2);
  const [committedZoom, setCommittedZoom] = useState(2);
  const api = useMemo(() => sliderPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <View layout={{ gap: tokens.spacing.md }}>
          <Slider.Root
            label={s.volume}
            defaultValue={40}
            step={5}
            variant="stepped"
            formatValue={(value) => format(s.percent, { value })}
            onValueCommit={setCommittedVolume}
          />
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {format(s.committedReadout, { value: committedVolume })}
          </Text>
        </View>
      </DemoSection>

      <DemoSection title={s.variants} description={s.variantsDescription}>
        <View layout={{ gap: tokens.spacing.md }}>
          <Slider.Root
            label={s.brightness}
            defaultValue={65}
            variant="continuous"
            formatValue={(value) => format(s.percent, { value: Math.round(value) })}
          />
        </View>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.md }}>
          <Slider.Root
            label={s.small}
            size="sm"
            defaultValue={35}
            formatValue={(value) => format(s.percent, { value: Math.round(value) })}
          />
          <Slider.Root
            label={s.large}
            size="lg"
            defaultValue={75}
            formatValue={(value) => format(s.percent, { value: Math.round(value) })}
          />
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <Slider.Root
          label={s.locked}
          defaultValue={50}
          disabled
          formatValue={(value) => format(s.percent, { value })}
        />
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <Slider.Root
          label={s.zoom}
          min={1}
          max={5}
          step={0.5}
          variant="stepped"
          value={zoom}
          onValueChange={setZoom}
          onValueCommit={setCommittedZoom}
          formatValue={(value) => format(s.zoomValue, { value: value.toFixed(1) })}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.controlledReadout, {
            live: zoom.toFixed(1),
            committed: committedZoom.toFixed(1),
          })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <Slider.Root
          label={s.balance}
          min={0}
          max={100}
          step={10}
          defaultValue={50}
          api={api}
          formatValue={(value) => format(s.percent, { value })}
        />
        <DemoRow>
          <Button.Root
            label={s.decAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.decrement("api");
            }}
          />
          <Button.Root
            label={s.incAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.increment("api");
            }}
          />
          <Button.Root
            label={s.resetAction}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.setValue(50, "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
