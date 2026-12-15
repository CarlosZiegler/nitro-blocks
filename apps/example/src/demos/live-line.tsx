import { useEffect, useRef, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Chip } from "nitro-blocks/chip";
import { LiveLine, useLiveLine, useLiveStream, type LiveLineScrubPoint, type LiveStream } from "nitro-blocks/live-line";
import { Switch } from "nitro-blocks/switch";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { defineStrings, format, useStrings } from "../i18n";
import { launch } from "../launch";
import { DemoPage } from "../shell/DemoPage";
import { DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleBody:
      "A live stock price, with a tick every quarter second at its own time. The line scrolls with the clock, the dot rides its tip, and the badge, arrows and color follow the trend. Touch and drag to read a moment.",
    price: "Price",
    windows: "Time window",
    window10: "10 s",
    window30: "30 s",
    window60: "1 min",
    previousClose: "Previous close",
    scrubbing: "{value} at {time}",
    scrubHint: "Drag across the chart to read a value.",
    variants: "Variants",
    variantsBody: "A plain line with a quiet badge and a tight range, so a few beats per minute of a heart rate read clearly.",
    heartRate: "Heart rate",
    bpm: "{value} bpm",
    multiTitle: "Several series",
    multiBody: "Three lines from one stream, each with its own dot. Tap a chip to hide a line.",
    multi: "Market odds",
    yes: "Yes",
    no: "No",
    maybe: "Maybe",
    states: "States",
    statesBody: "Loading, paused and empty. A breathing line until data arrives. Pause stops the scroll; on resume the line catches up.",
    loadingLabel: "Server latency",
    paused: "Pause",
    empty: "Waiting for data",
    emptyLabel: "Orders",
    streamTitle: "Stream at 60 Hz",
    streamBody: "2,000 values in a native ring buffer, a new one every frame, with no React render per value.",
    load: "Requests per second",
  },
});

/** A random walk near `center`, pushed at its own time every `interval` seconds. */
function useWalk(push: (value: number, time: number) => void, center: number, spread: number, interval: number) {
  const last = useRef(center);
  useEffect(() => {
    const id = setInterval(() => {
      const pull = (center - last.current) * 0.06;
      last.current = Math.max(0, last.current + pull + (Math.random() - 0.5) * spread);
      push(Math.round(last.current * 100) / 100, Date.now() / 1000);
    }, interval * 1000);
    return () => clearInterval(id);
  }, [push, center, spread, interval]);
}

const seedValues = (count: number, center: number, spread: number) =>
  Array.from({ length: count }, (_, index) => center + Math.sin(index / 4) * spread + Math.cos(index / 2.3) * spread * 0.4);

function usePushAt(stream: LiveStream, series = 0) {
  return useRef((value: number, time: number) => stream.pushAt(time, value, series)).current;
}

export default function LiveLineDemo() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();

  const price = useLiveStream(400, seedValues(120, 182, 2), { interval: 0.25 });
  useWalk(usePushAt(price), 182, 1.2, 0.25);
  const [scrub, setScrub] = useState<LiveLineScrubPoint | null>(null);

  const heart = useLiveLine(30, seedValues(30, 72, 2));
  useWalk(useRef((value: number) => heart.push(value)).current, 72, 3, 1);

  const odds = useLiveStream(240, [], { series: 3, interval: 0.5 });
  useWalk(usePushAt(odds, 0), 0.55, 0.03, 0.5);
  useWalk(usePushAt(odds, 1), 0.3, 0.03, 0.5);
  useWalk(usePushAt(odds, 2), 0.15, 0.02, 0.5);
  const [hidden, setHidden] = useState<readonly number[]>([]);

  const latency = useLiveStream(120, [], { interval: 0.5 });
  const [loaded, setLoaded] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLoaded(true), 2500);
    return () => clearTimeout(id);
  }, []);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const pushLatency = usePushAt(latency);
  useWalk(useRef((value: number, time: number) => loadedRef.current && pushLatency(value, time)).current, 48, 8, 0.5);
  const orders = useLiveStream(60);

  const stream = useLiveStream(2000, seedValues(40, 420, 30), { interval: 1 / 60 });
  useWalk(useRef((value: number) => stream.push(value)).current, 420, 26, 1 / 60);

  const money = (value: number) => `$${value.toFixed(2)}`;
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const time = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString();

  return (
    <DemoPage>
      <DemoSection featured title={copy.example} description={copy.exampleBody}>
        <LiveLine.Root
          label={copy.price}
          stream={price}
          defaultWindow={30}
          windows={[
            { label: copy.window10, seconds: 10 },
            { label: copy.window30, seconds: 30 },
            { label: copy.window60, seconds: 60 },
          ]}
          windowsLabel={copy.windows}
          momentum
          reference={{ value: 182, label: copy.previousClose }}
          formatValue={money}
          formatTime={time}
          onScrub={setScrub}
          size="lg"
          height={launch.present ? 238 : undefined}
        >
          <LiveLine.Windows />
          <LiveLine.Value />
          <LiveLine.Plot />
        </LiveLine.Root>
        {launch.present ? null : (
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
            {scrub ? format(copy.scrubbing, { value: money(scrub.value), time: time(scrub.time) }) : copy.scrubHint}
          </Text>
        )}
      </DemoSection>

      <DemoSection title={copy.variants} description={copy.variantsBody}>
        <View layout={{ padding: tokens.spacing.lg, gap: tokens.spacing.sm }} style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card }}>
          <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{copy.heartRate}</Text>
          <LiveLine.Root
            label={copy.heartRate}
            buffer={heart.buffer}
            interval={1}
            tone="momentum"
            variant="line"
            badge={{ variant: "minimal" }}
            valueGuide={false}
            exaggerate
            showGrid={false}
            formatValue={(value) => format(copy.bpm, { value: Math.round(value) })}
          />
        </View>
      </DemoSection>

      <DemoSection title={copy.multiTitle} description={copy.multiBody}>
        <View layout={{ flexDirection: "row", gap: tokens.spacing.sm }}>
          {[copy.yes, copy.no, copy.maybe].map((name, index) => (
            <Chip.Root
              key={name}
              label={name}
              selectable
              selected={!hidden.includes(index)}
              onToggle={(selected) => setHidden((current) => (selected ? current.filter((entry) => entry !== index) : [...current, index]))}
            />
          ))}
        </View>
        <LiveLine.Root
          label={copy.multi}
          stream={odds}
          window={60}
          variant="line"
          series={[{ label: copy.yes }, { label: copy.no }, { label: copy.maybe }]}
          hiddenSeries={hidden}
          formatValue={percent}
        />
      </DemoSection>

      <DemoSection title={copy.streamTitle} description={copy.streamBody}>
        <LiveLine.Root label={copy.load} stream={stream} window={20} tone="momentum" variant="line" formatValue={(value) => value.toFixed(0)}>
          <LiveLine.Value />
          <LiveLine.Plot />
        </LiveLine.Root>
      </DemoSection>

      <DemoSection title={copy.states} description={copy.statesBody}>
        <Switch.Root label={copy.paused} value={paused} onValueChange={(value) => setPaused(value === true)} />
        <LiveLine.Root
          label={copy.loadingLabel}
          stream={latency}
          window={20}
          loading={!loaded}
          paused={paused}
          size="sm"
          formatValue={(value) => `${Math.round(value)} ms`}
        />
        <LiveLine.Root label={copy.emptyLabel} stream={orders} window={20} size="sm" emptyText={copy.empty} />
      </DemoSection>
    </DemoPage>
  );
}
