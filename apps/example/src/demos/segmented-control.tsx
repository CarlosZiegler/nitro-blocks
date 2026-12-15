import { useMemo, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { SegmentedControl, segmentedControlPrimitive } from "nitro-blocks/segmented-control";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleDescription: "The range of a calendar view.",
    rangeLabel: "Date range",
    day: "Day",
    week: "Week",
    month: "Month",
    variants: "Variants",
    variantsDescription: "Text, mixed text and icon, or icon-only segments, backed by the native control.",
    viewLabel: "Project view",
    list: "List",
    grid: "Grid",
    timeline: "Timeline",
    alignLabel: "Text alignment",
    alignLeft: "Align left",
    alignCenter: "Align center",
    alignRight: "Align right",
    glassTitle: "Liquid Glass",
    glassDescription: "Floating over rich content. With glass off it draws an opaque fallback.",
    cameraLabel: "Capture mode",
    photo: "Photo",
    video: "Video",
    portrait: "Portrait",
    sizesTitle: "Sizes",
    smallLabel: "Small control",
    largeLabel: "Large control",
    map: "Map",
    statesTitle: "States",
    statesDescription: "Disabled: the whole control, or one segment such as Timeline above.",
    lockedLabel: "Locked mode",
    controlledTitle: "Controlled",
    controlledLabel: "Map layer",
    standard: "Standard",
    transit: "Transit",
    satellite: "Satellite",
    readout: "Active layer: {value}",
    controllerTitle: "Controller",
    controllerLabel: "Sort order",
    recent: "Recent",
    name: "Name",
    size: "Size",
    selectName: "Select Name",
    selectSize: "Select Size",
  },
});

export default function SegmentedControlDemo() {
  const s = useStrings(strings);
  const { tokens } = useTheme();
  const [layer, setLayer] = useState("standard");
  const api = useMemo(() => segmentedControlPrimitive.createApi(), []);

  return (
    <DemoPage>
      <DemoSection title={s.example} description={s.exampleDescription}>
        <SegmentedControl.Root label={s.rangeLabel} defaultValue="week">
          <SegmentedControl.Segment value="day" label={s.day} />
          <SegmentedControl.Segment value="week" label={s.week} />
          <SegmentedControl.Segment value="month" label={s.month} />
        </SegmentedControl.Root>
      </DemoSection>

      <DemoSection title={s.variants} description={s.variantsDescription}>

        <SegmentedControl.Root label={s.viewLabel} defaultValue="list" variant="mixed">
          <SegmentedControl.Segment value="list" label={s.list}>
            <SegmentedControl.Icon iosSymbol="list.bullet" androidDrawable="ic_menu_sort_by_size" />
          </SegmentedControl.Segment>
          <SegmentedControl.Segment value="grid" label={s.grid}>
            <SegmentedControl.Icon iosSymbol="square.grid.2x2" androidDrawable="ic_menu_gallery" />
          </SegmentedControl.Segment>
          <SegmentedControl.Segment value="timeline" label={s.timeline} disabled />
        </SegmentedControl.Root>

        <SegmentedControl.Root label={s.alignLabel} defaultValue="left" variant="icon">
          <SegmentedControl.Segment value="left" label={s.alignLeft} icon={{ iosSymbol: "text.alignleft", androidDrawable: "ic_menu_sort_by_size" }} />
          <SegmentedControl.Segment value="center" label={s.alignCenter} icon={{ iosSymbol: "text.aligncenter", androidDrawable: "ic_menu_sort_by_size" }} />
          <SegmentedControl.Segment value="right" label={s.alignRight} icon={{ iosSymbol: "text.alignright", androidDrawable: "ic_menu_sort_by_size" }} />
        </SegmentedControl.Root>
      </DemoSection>

      <DemoSection title={s.sizesTitle}>
        <View layout={{ gap: tokens.spacing.md }}>
          <SegmentedControl.Root label={s.smallLabel} size="sm" defaultValue="one">
            <SegmentedControl.Segment value="one" label={s.map} />
            <SegmentedControl.Segment value="two" label={s.list} />
          </SegmentedControl.Root>
          <SegmentedControl.Root label={s.largeLabel} size="lg" defaultValue="one">
            <SegmentedControl.Segment value="one" label={s.map} />
            <SegmentedControl.Segment value="two" label={s.list} />
          </SegmentedControl.Root>
        </View>
      </DemoSection>

      <DemoSection title={s.statesTitle} description={s.statesDescription}>
        <SegmentedControl.Root label={s.lockedLabel} defaultValue="day" disabled>
          <SegmentedControl.Segment value="day" label={s.day} />
          <SegmentedControl.Segment value="week" label={s.week} />
        </SegmentedControl.Root>
      </DemoSection>

      <DemoSection title={s.glassTitle} description={s.glassDescription} backdrop>
        <SegmentedControl.Root label={s.cameraLabel} defaultValue="photo" glass>
          <SegmentedControl.Segment value="photo" label={s.photo} />
          <SegmentedControl.Segment value="video" label={s.video} />
          <SegmentedControl.Segment value="portrait" label={s.portrait} />
        </SegmentedControl.Root>
      </DemoSection>

      <DemoSection title={s.controlledTitle}>
        <SegmentedControl.Root label={s.controlledLabel} value={layer} onValueChange={setLayer}>
          <SegmentedControl.Segment value="standard" label={s.standard} />
          <SegmentedControl.Segment value="transit" label={s.transit} />
          <SegmentedControl.Segment value="satellite" label={s.satellite} />
        </SegmentedControl.Root>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {format(s.readout, { value: layer })}
        </Text>
      </DemoSection>

      <DemoSection title={s.controllerTitle}>
        <SegmentedControl.Root label={s.controllerLabel} defaultValue="recent" api={api}>
          <SegmentedControl.Segment value="recent" label={s.recent} />
          <SegmentedControl.Segment value="name" label={s.name} />
          <SegmentedControl.Segment value="size" label={s.size} />
        </SegmentedControl.Root>
        <DemoRow>
          <Button.Root
            label={s.selectName}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.select("name", "api");
            }}
          />
          <Button.Root
            label={s.selectSize}
            size="sm"
            variant="secondary"
            onPress={() => {
              api.current?.select("size", "api");
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
