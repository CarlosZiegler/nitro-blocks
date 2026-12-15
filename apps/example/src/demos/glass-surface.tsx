import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { GlassSurface, Toolbar, toolbarActionPrimitive, type ToolbarSize } from "nitro-blocks/glass-surface";
import { SegmentedControl } from "nitro-blocks/segmented-control";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { Backdrop } from "../shell/Backdrop";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";
import { usePressEcho } from "../shell/PressEcho";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "An inbox toolbar: groups and lone actions float on Liquid Glass and merge when they come close.",
    back: "Back",
    inbox: "Inbox",
    unread: "12 unread",
    share: "Share",
    edit: "Edit",
    compose: "Compose",
    done: "Done",
    variants: "Variants",
    variantsNote: "Regular, the more transparent clear, and solid, which is always opaque.",
    regular: "Regular",
    clear: "Clear",
    solid: "Solid",
    material: "Material",
    sizes: "Sizes",
    bar: "One bar",
    barNote: "bar draws one capsule behind every action, like a bottom toolbar.",
    filter: "Filter",
    sort: "Sort",
    search: "Search",
    trash: "Delete",
    states: "States",
    statesNote: "A disabled action dims and ignores touch, VoiceOver and the agent.",
    glass: "Liquid Glass",
    glassNote: "Opaque fallback: the solid variant stays opaque whatever the Glass setting; its prominent action uses the accent fill.",
    surface: "Free-form glass",
    surfaceNote: "Free-form glass for floating chrome such as a player.",
    nowPlaying: "Now playing",
    track: "Morning Commute, Episode 12",
    controller: "Controller",
    controllerNote: "The api presses an action through the same path as touch and the agent.",
    pressFromApi: "Press Done from api",
    log: "Last action: {action} ({source})",
  },
});

const sizes: readonly ToolbarSize[] = ["sm", "md", "lg"];
const materials = ["regular", "clear", "solid"] as const;

export default function GlassSurfaceDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [log, setLog] = useState<{ action: string; source: string }>();
  const [material, setMaterial] = useState<(typeof materials)[number]>("regular");
  const [api] = useState(() => toolbarActionPrimitive.createApi());
  const echo = usePressEcho();
  // The log sits in the first section; the echo shows each press wherever the page is scrolled.
  const record = (action: string) => (details: { source: string }) => {
    setLog({ action, source: details.source });
    echo(action)();
  };
  return (
    <DemoPage>
      <DemoSection featured title={t.example} description={t.exampleNote} backdrop>
        <Toolbar.Root variant={launch.present ? material : undefined}>
          <Toolbar.Leading>
            <Toolbar.Action symbol="chevron.left" label={t.back} onPress={record(t.back)} />
          </Toolbar.Leading>
          <Toolbar.Title subtitle={t.unread}>{t.inbox}</Toolbar.Title>
          <Toolbar.Trailing>
            <Toolbar.Group>
              <Toolbar.Action symbol="square.and.arrow.up" label={t.share} onPress={record(t.share)} />
              <Toolbar.Action symbol="pencil" label={t.edit} onPress={record(t.edit)} />
            </Toolbar.Group>
          </Toolbar.Trailing>
        </Toolbar.Root>
        <Toolbar.Root variant={launch.present ? material : undefined}>
          <Toolbar.Spacer />
          <Toolbar.Action symbol="square.and.pencil" label={t.compose} onPress={record(t.compose)} />
          <Toolbar.Action label={t.done} prominent onPress={record(t.done)} />
        </Toolbar.Root>
        {launch.present ? (
          <SegmentedControl.Root
            label={t.material}
            value={material}
            options={materials.map((value) => ({ value, label: t[value] }))}
            onValueChange={(value) => setMaterial(value as typeof material)}
          />
        ) : log ? (
          <Text {...textStyle(tokens, "footnote", tokens.colors.foreground)}>
            {format(t.log, { action: log.action, source: log.source })}
          </Text>
        ) : null}
      </DemoSection>
      <DemoSection title={t.variants} description={t.variantsNote} backdrop>
        {materials.map((variant) => (
          <Toolbar.Root key={variant} variant={variant}>
            <Toolbar.Title align="leading">{t[variant]}</Toolbar.Title>
            <Toolbar.Group>
              <Toolbar.Action symbol="line.3.horizontal.decrease" label={t.filter} onPress={record(t.filter)} />
              <Toolbar.Action symbol="arrow.up.arrow.down" label={t.sort} onPress={record(t.sort)} />
            </Toolbar.Group>
            <Toolbar.Action label={t.done} prominent onPress={record(t.done)} />
          </Toolbar.Root>
        ))}
      </DemoSection>
      <DemoSection title={t.sizes} backdrop>
        {sizes.map((size) => (
          <Toolbar.Root key={size} size={size}>
            <Toolbar.Action symbol="chevron.left" label={t.back} onPress={record(t.back)} />
            <Toolbar.Title>{t.inbox}</Toolbar.Title>
            <Toolbar.Action symbol="square.and.pencil" label={t.compose} onPress={record(t.compose)} />
          </Toolbar.Root>
        ))}
      </DemoSection>
      <DemoSection title={t.bar} description={t.barNote} backdrop>
        <Toolbar.Root bar>
          <Toolbar.Action symbol="magnifyingglass" label={t.search} onPress={record(t.search)} />
          <Toolbar.Spacer />
          <Toolbar.Action symbol="square.and.arrow.up" label={t.share} onPress={record(t.share)} />
          <Toolbar.Spacer />
          <Toolbar.Action symbol="trash" label={t.trash} onPress={record(t.trash)} />
        </Toolbar.Root>
      </DemoSection>
      <DemoSection title={t.surface} description={t.surfaceNote}>
        <Backdrop height={140}>
          <GlassSurface radius="card" padding="lg" layout={{ gap: tokens.spacing.xxs }}>
            <Text {...textStyle(tokens, "headline")}>{t.nowPlaying}</Text>
            <Text {...textStyle(tokens, "subheadline", tokens.colors.muted)}>{t.track}</Text>
          </GlassSurface>
        </Backdrop>
      </DemoSection>
      <DemoSection title={t.states} description={t.statesNote} backdrop>
        <Toolbar.Root>
          <Toolbar.Group>
            <Toolbar.Action symbol="square.and.arrow.up" label={t.share} onPress={record(t.share)} />
            <Toolbar.Action symbol="trash" label={t.trash} disabled onPress={record(t.trash)} />
          </Toolbar.Group>
          <Toolbar.Spacer />
          <Toolbar.Action label={t.done} prominent disabled onPress={record(t.done)} />
        </Toolbar.Root>
      </DemoSection>
      <DemoSection title={t.glass} description={t.glassNote} backdrop>
        <Toolbar.Root variant="solid">
          <Toolbar.Action symbol="chevron.left" label={t.back} onPress={record(t.back)} />
          <Toolbar.Title>{t.inbox}</Toolbar.Title>
          <Toolbar.Action label={t.done} prominent onPress={record(t.done)} />
        </Toolbar.Root>
      </DemoSection>
      <DemoSection title={t.controller} description={t.controllerNote} backdrop>
        <Toolbar.Root>
          <Toolbar.Spacer />
          <Toolbar.Action label={t.done} prominent api={api} onPress={record(t.done)} />
        </Toolbar.Root>
        <Button.Root label={t.pressFromApi} onPress={() => {
            api.current?.press();
          }} />
      </DemoSection>
    </DemoPage>
  );
}
