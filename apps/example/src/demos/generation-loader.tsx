import { useEffect, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import {
  GenerationLoader,
  generationLoaderPrimitive,
  type GenerationLoaderStatus,
} from "nitro-blocks/generation-loader";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { Backdrop } from "../shell/Backdrop";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody: "An image generator drawing a lake at dawn. A churning mosaic over a blur dissolves into the picture when it arrives.",
    label: "A calm lake at dawn",
    generating: "Generating",
    generate: "Generate",
    cellsTitle: "Cell size",
    cellsBody: "Fine, medium and coarse cells, in the default, accent and neutral tones.",
    controller: "Controller",
    controllerBody: "The app reads the status of the example's loader through its controller.",
    read: "Read state",
    readout: "{status}, busy: {busy}",
    missing: "No controller",
  },
});

const artworkHeight = launch.present ? 310 : 220;

/** A stand-in for a generated picture: a gradient with a sun and a horizon. */
function Artwork() {
  const { tokens } = useTheme();
  return (
    <Backdrop height={artworkHeight}>
      <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <View layout={{ width: 64, height: 64 }} style={{ background: "#FFD68A", cornerRadius: 32 }} />
      </View>
      <View layout={{ height: 40 }} style={{ background: tokens.colors.accentSoft, cornerRadius: tokens.radius.sm }} />
    </Backdrop>
  );
}

/** Flips to `complete` a moment after each run starts, like a model finishing. */
function useFakeGeneration(): [GenerationLoaderStatus, () => void] {
  const [run, setRun] = useState(0);
  const [status, setStatus] = useState<GenerationLoaderStatus>("generating");
  useEffect(() => {
    setStatus("generating");
    const timer = setTimeout(() => setStatus("complete"), 2600);
    return () => clearTimeout(timer);
  }, [run]);
  return [status, () => setRun((value) => value + 1)];
}

export default function GenerationLoaderDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [status, regenerate] = useFakeGeneration();
  const [api] = useState(() => generationLoaderPrimitive.createApi());
  const [report, setReport] = useState<string>(copy.missing);
  const muted = textStyle(tokens, "footnote", tokens.colors.muted);

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <GenerationLoader.Root label={copy.label} busyLabel={copy.generating} status={status} api={api} layout={{ height: artworkHeight }}>
          <Artwork />
        </GenerationLoader.Root>
        <Button.Root label={copy.generate} variant="secondary" onPress={regenerate} />
      </DemoSection>

      <DemoSection title={copy.cellsTitle} description={copy.cellsBody}>
        <DemoRow>
          <GenerationLoader.Root label={copy.label} cellSize={4} layout={{ width: 96, height: 96 }} />
          <GenerationLoader.Root label={copy.label} cellSize={12} tone="accent" layout={{ width: 96, height: 96 }} />
          <GenerationLoader.Root label={copy.label} cellSize={20} tone="neutral" layout={{ width: 96, height: 96 }} />
        </DemoRow>
      </DemoSection>

      <DemoSection title={copy.controller} description={copy.controllerBody}>
        <Button.Root
          label={copy.read}
          variant="primary"
          onPress={() => {
            const state = api.current?.getState();
            setReport(state ? format(copy.readout, { status: state.status, busy: String(state.busy) }) : copy.missing);
          }}
        />
        <Text {...muted}>{report}</Text>
      </DemoSection>
    </DemoPage>
  );
}
