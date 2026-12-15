import { Text } from "nitro-ui-renderer";
import { Carousel, carouselPrimitive, PageIndicator, useCarouselPart, type CarouselProps } from "../../src/components/carousel";

type Trip = { id: string; city: string };
const trips: readonly Trip[] = [
  { id: "lis", city: "Lisbon" },
  { id: "osl", city: "Oslo" },
];

const styles = {
  item: ({ tokens, state }) => ({ style: { background: state.selected ? tokens.colors.accentSoft : tokens.colors.surface } }),
  indicator: () => ({ layout: { marginTop: 8 } }),
} satisfies CarouselProps<Trip>["styles"];

const api = carouselPrimitive.createApi();

<Carousel.Root
  label="Featured trips"
  items={trips}
  getKey={(trip) => trip.id}
  renderItem={(trip, { selected }) => <Text>{selected ? trip.city.toUpperCase() : trip.city}</Text>}
  itemLabel={(trip) => trip.city}
  positionLabel={(position, count) => `${position} of ${count}`}
  itemWidth="80%"
  align="center"
  loop
  autoplayInterval={5}
  effect="parallax"
  snap="free"
  direction="rtl"
  accessibilityMode="items"
  styles={styles}
  api={api}
  onValueChange={(index, details) => details.reason === "swipe" && details.source === "user" && index}
>
  <Carousel.Viewport />
  <Carousel.Indicator variant="dots" size="sm" maxVisible={5} />
</Carousel.Root>;

<Carousel.Root label="Widths" items={trips} getKey={(trip) => trip.id} renderItem={() => null} itemWidth={(trip) => (trip.id === "lis" ? 240 : "60%")} />;

api.current?.select(1, "api");
api.current?.play();

<PageIndicator.Root count={5} label="Photos" defaultValue={2} onValueChange={(index, details) => details.reason === "indicator" && index} />;

// @ts-expect-error Items render through renderItem, keyed by getKey.
<Carousel.Root label="Trips" items={trips} renderItem={() => null} />;
// @ts-expect-error The carousel needs a spoken name.
<Carousel.Root items={trips} getKey={(trip) => trip.id} renderItem={() => null} />;
// @ts-expect-error Effects are none, scale or parallax.
<Carousel.Root label="Trips" items={trips} getKey={(trip) => trip.id} renderItem={() => null} effect="flip" />;
// @ts-expect-error A width is points or a percentage.
<Carousel.Root label="Trips" items={trips} getKey={(trip) => trip.id} renderItem={() => null} itemWidth="wide" />;
// @ts-expect-error Indicator variants are dots or stretch.
<PageIndicator.Root count={3} label="Pages" variant="bars" />;
// @ts-expect-error Custom parts must belong to this family.
<Carousel.Viewport part="wrong" />;

function CustomPart() {
  useCarouselPart({ part: "item" }, "viewport");
  // @ts-expect-error Another family's part cannot attach.
  useCarouselPart({ part: "panel" }, "viewport");
}
