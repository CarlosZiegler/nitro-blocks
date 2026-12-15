import { useState } from "react";
import { Image, Text, View } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Carousel, carouselPrimitive, PageIndicator, type CarouselChangeReason } from "nitro-blocks/carousel";
import { textStyle, useTheme } from "nitro-blocks/theme";
import canyon from "../assets/photos/canyon.jpg";
import dunes from "../assets/photos/dunes.jpg";
import fjord from "../assets/photos/fjord.jpg";
import glacier from "../assets/photos/glacier.jpg";
import harbor from "../assets/photos/harbor.jpg";
import meadow from "../assets/photos/meadow.jpg";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    featured: "Featured trips",
    featuredNote:
      "Featured trips on a travel home screen. Snaps one card per swipe with a peek of the neighbours; the dots stretch with the finger.",
    position: "{position} of {count}",
    dunes: "Desert dunes",
    fjord: "Northern fjord",
    harbor: "Harbor at dusk",
    meadow: "Spring meadow",
    glacier: "Glacier walk",
    canyon: "Red canyon",
    effects: "Effects",
    effectsNote: "Scale and parallax run natively from the scroll position.",
    scale: "Scale",
    parallax: "Parallax",
    loop: "Loop and autoplay",
    loopNote: "Swipe past the last card to reach the first. Autoplay pauses on touch, with VoiceOver and with Reduce Motion.",
    pause: "Pause",
    play: "Play",
    widths: "Variable widths",
    widthsNote: "Start-aligned cards of different widths, with free momentum before the snap.",
    large: "Large data",
    largeNote: "Ten thousand items; only the ones near the viewport are mounted.",
    item: "Item {number}",
    controlled: "Controlled",
    controlledNote: "The screen owns the index and declines autoplay moves to the last card.",
    selected: "Index {index} · {reason}",
    accessibility: "Accessibility & i18n",
    rtl: "Right to left",
    rtlNote: "Right to left: the strip and the dots are mirrored.",
    indicator: "Page indicator",
    indicatorNote: "The same dots on their own, for any paged content.",
    pages: "Pages",
    dots: "Dots",
    controller: "Controller",
    controllerNote: "The api moves the strip with the same spring as touch and the agent.",
    previous: "Previous",
    next: "Next",
    status: "Last result: {status}",
    none: "none",
  },
});

type Trip = { id: string; name: "dunes" | "fjord" | "harbor" | "meadow" | "glacier" | "canyon"; image: typeof dunes };

const trips: readonly Trip[] = [
  { id: "dunes", name: "dunes", image: dunes },
  { id: "fjord", name: "fjord", image: fjord },
  { id: "harbor", name: "harbor", image: harbor },
  { id: "meadow", name: "meadow", image: meadow },
  { id: "glacier", name: "glacier", image: glacier },
  { id: "canyon", name: "canyon", image: canyon },
];

const many = Array.from({ length: 10_000 }, (_, index) => ({ id: `item-${index}`, number: index + 1 }));

const photoLayout = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } as const;

function TripCard({ trip, title }: { trip: Trip; title: string }) {
  const { tokens } = useTheme();
  return (
    <View layout={{ flex: 1 }}>
      <Image image={trip.image} layout={photoLayout} resizeMode="cover" />
      <View layout={{ position: "absolute", left: tokens.spacing.md, bottom: tokens.spacing.md }}>
        <View
          layout={{ paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.xs }}
          style={{ background: tokens.colors.overlay, cornerRadius: tokens.radius.full }}
        >
          <Text {...textStyle(tokens, "subheadline", tokens.colors.overlayForeground)}>{title}</Text>
        </View>
      </View>
    </View>
  );
}

export default function CarouselDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [api] = useState(() => carouselPrimitive.createApi());
  const [status, setStatus] = useState<string>(t.none);
  const [controlled, setControlled] = useState(0);
  const [reason, setReason] = useState<CarouselChangeReason | "none">("none");
  const [playing, setPlaying] = useState(true);
  const [page, setPage] = useState(1);
  const [loopApi] = useState(() => carouselPrimitive.createApi());
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const position = (index: number, count: number) => format(t.position, { position: index, count });
  const card = (trip: Trip) => <TripCard trip={trip} title={t[trip.name]} />;
  const tripLabel = (trip: Trip) => t[trip.name];

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.featuredNote}>
        <Carousel.Root
          label={t.featured}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          itemWidth="84%"
          agentId="carousel-featured"
        />
      </DemoSection>

      <DemoSection title={t.effects} description={t.effectsNote}>
        <Text {...note}>{t.scale}</Text>
        <Carousel.Root
          label={t.scale}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          itemWidth="70%"
          gap={0}
          height={180}
          effect="scale"
        />
        <Text {...note}>{t.parallax}</Text>
        <Carousel.Root
          label={t.parallax}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          height={180}
          effect="parallax"
        />
      </DemoSection>

      <DemoSection title={t.loop} description={t.loopNote}>
        <Carousel.Root
          label={t.loop}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          itemWidth="90%"
          height={180}
          loop
          autoplayInterval={4}
          api={loopApi}
        />
        <DemoRow>
          <Button.Root
            label={playing ? t.pause : t.play}
            variant="secondary"
            size="sm"
            onPress={() => {
              const result = playing ? loopApi.current?.pause() : loopApi.current?.play();
              if (result === "accepted") setPlaying(!playing);
            }}
          />
        </DemoRow>
      </DemoSection>

      <DemoSection title={t.widths} description={t.widthsNote}>
        <Carousel.Root
          label={t.widths}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          itemWidth={(_, index) => [220, 150, 260, 180, 200, 160][index] ?? 200}
          align="start"
          snap="free"
          height={150}
        >
          <Carousel.Viewport />
        </Carousel.Root>
      </DemoSection>

      <DemoSection title={t.large} description={t.largeNote}>
        <Carousel.Root
          label={t.large}
          items={many}
          getKey={(item) => item.id}
          itemLabel={(item) => format(t.item, { number: item.number })}
          positionLabel={position}
          renderItem={(item) => (
            <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text {...textStyle(tokens, "title2", tokens.colors.foreground)}>{format(t.item, { number: item.number })}</Text>
            </View>
          )}
          itemWidth="60%"
          height={120}
        >
          <Carousel.Viewport />
          <Carousel.Indicator variant="dots" size="sm" />
        </Carousel.Root>
      </DemoSection>

      <DemoSection title={t.indicator} description={t.indicatorNote}>
        <PageIndicator.Root count={8} label={t.pages} value={page} onValueChange={(next) => setPage(next)} positionLabel={position} />
        <PageIndicator.Root count={20} label={t.dots} variant="dots" defaultValue={10} positionLabel={position} />
      </DemoSection>

      <DemoSection title={t.accessibility} description={t.rtlNote}>
        <Carousel.Root
          label={t.rtl}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          itemWidth="80%"
          height={150}
          direction="rtl"
        />
      </DemoSection>

      <DemoSection title={t.controlled} description={t.controlledNote}>
        <Carousel.Root
          label={t.controlled}
          items={trips}
          getKey={(trip) => trip.id}
          itemLabel={tripLabel}
          positionLabel={position}
          renderItem={card}
          height={160}
          value={controlled}
          autoplayInterval={3}
          onValueChange={(next, details) => {
            setReason(details.reason);
            if (details.reason === "autoplay" && next === trips.length - 1) {
              details.preventDefault();
              return;
            }
            setControlled(next);
          }}
          api={api}
        />
        <Text {...note}>{format(t.selected, { index: controlled, reason })}</Text>
      </DemoSection>

      <DemoSection title={t.controller} description={t.controllerNote}>
        <DemoRow>
          <Button.Root label={t.previous} variant="secondary" size="sm" onPress={() => setStatus(api.current?.previous() ?? t.none)} />
          <Button.Root label={t.next} variant="secondary" size="sm" onPress={() => setStatus(api.current?.next() ?? t.none)} />
        </DemoRow>
        <Text {...note}>{format(t.status, { status })}</Text>
      </DemoSection>
    </DemoPage>
  );
}
