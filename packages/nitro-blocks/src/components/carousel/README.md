# Carousel

A carousel pages through a row of items: featured trips, product photos, onboarding cards. The strip snaps to each item, can show a peek of its neighbours, loops, plays on its own and drives a page indicator. All of it runs on a native scroll view: snapping, the spring of programmatic moves, autoplay, the scale and parallax effects and the indicator's morph follow the finger without a JavaScript frame loop. Only the items near the viewport are mounted, so a carousel of thousands of items costs a handful of views.

Use `Tabs` to switch between panels of one screen, and `ListGroup` or `Grid` for content people scan rather than page through. `PageIndicator` is also available on its own for any paged content.

## Anatomy

```tsx
import { Text } from "nitro-ui-renderer";
import { Carousel } from "nitro-blocks/carousel";

const trips = [{ id: "lisbon", city: "Lisbon" }];

export function CarouselAnatomy() {
  return (
    <Carousel.Root label="Featured trips" items={trips} getKey={(trip) => trip.id} renderItem={(trip) => <Text>{trip.city}</Text>}>
      <Carousel.Viewport />
      <Carousel.Indicator />
    </Carousel.Root>
  );
}
```

| Part | Description |
| --- | --- |
| `Root` | Owns the selected index, autoplay and the agent entry. Renders `Viewport` and, with more than one item, `Indicator` when it has no children. |
| `Viewport` | The native strip. Each mounted item sits in an `item` frame that clips its content. |
| `Indicator` | The page indicator linked to the strip: it follows the scroll position on every frame. |
| `PageIndicator.Root` | The same dots on their own, for paged content that is not a carousel. |

## Usage

```tsx
import { Text } from "nitro-ui-renderer";
import { Carousel } from "nitro-blocks/carousel";

type Trip = { id: string; city: string };

export function Featured({ trips }: { trips: readonly Trip[] }) {
  return (
    <Carousel.Root
      label="Featured trips"
      items={trips}
      getKey={(trip) => trip.id}
      itemLabel={(trip) => trip.city}
      positionLabel={(position, count) => `${position} of ${count}`}
      itemWidth="85%"
      renderItem={(trip) => <Text>{trip.city}</Text>}
    />
  );
}
```

## Variants and sizes

| Option | Values | Effect |
| --- | --- | --- |
| `itemWidth` | points, `"80%"`, or a function per item | Less than `"100%"` shows a peek of the neighbours. Items may differ in width. |
| `align` | `center` (default), `start` | Where a resting item sits. `start` keeps `inset` before the first item and after the last. |
| `snap` | `page` (default), `free` | `page` moves one item per swipe; `free` lets a fling travel several items, then snaps. |
| `effect` | `none` (default), `scale`, `parallax` | Applied natively from the scroll position: `scale` shrinks and dims items away from the center, `parallax` slides an item's content more slowly than its frame. `effectIntensity` (0…1) scales it. |
| `loop` | boolean | Swiping past the last item continues with the first, in both directions. |
| `direction` | `auto` (default), `ltr`, `rtl` | `auto` follows the platform layout direction. Right to left mirrors the strip and the indicator; item content reads normally. |

`Carousel.Indicator` and `PageIndicator.Root` take `variant` `stretch` (default; the active dot grows into a pill that slides between pages) or `dots` (equal dots, only the color moves), and `size` `sm` or `md` (6 or 8 pt dots). `maxVisible` (default 7) limits the drawn dots; the window follows the selection and its outer dots shrink.

## States

- **Moving**: while the strip moves, the linked indicator's pill stretches and slides with it frame by frame, and the `scale` or `parallax` effect follows the offset.
- **Autoplay**: `autoplayInterval` (seconds) advances one item at a time with `motion.spring.smooth`; a strip without `loop` rewinds to the first item after the last. A touch pauses it and the countdown restarts after the strip settles. Autoplay is off while VoiceOver or TalkBack runs, when motion is reduced and when `disabled`. The controller's `pause` and `play` (and the agent's) stop and resume it.
- **Disabled**: the strip does not scroll, items use `opacity.disabled` and the indicator ignores taps.
- **Reduced motion**: programmatic moves land at once, effects are off and autoplay stops; a drag still follows the finger.

## Controlled

`value`/`defaultValue`/`onValueChange` over the item index. `details.source` says who asked (`user`, `agent`, `api`) and `details.reason` says how: `swipe`, `autoplay`, `indicator`, `accessibility` or `command`. `details.preventDefault()` declines a change and the strip springs back to the selected item. A controlled change reports `requested` until the owner re-renders; when the owner keeps the old index, the strip returns to it. `onSettle` fires when the strip comes to rest.

```tsx
import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Carousel } from "nitro-blocks/carousel";

const slides = [{ id: "a", title: "Plan" }, { id: "b", title: "Book" }, { id: "c", title: "Go" }];

export function Onboarding() {
  const [index, setIndex] = useState(0);
  return (
    <Carousel.Root
      label="Getting started"
      items={slides}
      getKey={(slide) => slide.id}
      renderItem={(slide) => <Text>{slide.title}</Text>}
      value={index}
      onValueChange={(next, details) => {
        if (details.reason !== "autoplay") setIndex(next);
      }}
    />
  );
}
```

A standalone `PageIndicator.Root` has the same `value`/`defaultValue`/`onValueChange` with the reason `indicator`.

## Props

### Carousel.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required. The spoken and agent name. |
| `items` | `readonly Item[]` | required | Required. The data; only items near the viewport are mounted. |
| `getKey` | `(item, index) => string` | required | Required. A stable key per item, e.g. its record id. |
| `renderItem` | `(item, { index, selected }) => ReactNode` | required | Required. The content of one item. |
| `itemLabel` | `(item, index) => string` | — | Spoken name of an item, read with its position. Also the agent's options. |
| `positionLabel` | `(position, count) => string` | `"2 / 5"` | Localized spoken position, 1-based. |
| `value` | `number` | — | Controlled index. |
| `defaultValue` | `number` | `0` | Initial index when uncontrolled. |
| `onValueChange` | `(index, details: CarouselChangeDetails) => void` | — | Called before a change; `preventDefault()` declines. |
| `onSettle` | `(index: number) => void` | — | The strip came to rest. |
| `onItemPress` | `(item, index) => void` | — | VoiceOver double tap or TalkBack click on the adjustable carousel. |
| `disabled` | `boolean` | `false` | No scrolling, no selection, no autoplay. |
| `itemWidth` | `CarouselItemWidth \| (item, index) => CarouselItemWidth` | `"100%"` | Points or a share of the viewport. |
| `gap` | `number` | `spacing.md` | Space between items. |
| `align` | `"start" \| "center"` | `"center"` | Resting position. |
| `inset` | `number` | `spacing.lg` | Leading and trailing space with `align="start"`. |
| `height` | `number` | `220` | Height of the strip. |
| `loop` | `boolean` | `false` | Continue past the ends. |
| `autoplayInterval` | `number` | — | Seconds between automatic advances. |
| `effect` | `"none" \| "scale" \| "parallax"` | `"none"` | Native effect while moving. |
| `effectIntensity` | `number` | `1` | 0…1. |
| `snap` | `"page" \| "free"` | `"page"` | One item per swipe, or momentum then snap. |
| `windowSize` | `number` | `2` | Items mounted on each side of the visible ones. |
| `direction` | `"auto" \| "ltr" \| "rtl"` | `"auto"` | Layout direction of the strip. |
| `accessibilityMode` | `"adjustable" \| "items"` | `"adjustable"` | See Accessibility. |
| `accessibilityHint` | `string` | — | VoiceOver hint of the adjustable carousel. |
| `api` | `Controller<CarouselActions>` | — | From `carouselPrimitive.createApi()`. |
| `agentId` | `string` | — | Agent identity. |
| `styles` | `CarouselStyles` | — | Per-part style resolvers. |
| `layout` | `LayoutStyleProps` | — | Layout of the root. |
| `children` | `ReactNode` | `Viewport` and `Indicator` | Custom anatomy. |

### Carousel.Viewport

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `CarouselPart` | `"viewport"` | Style slot. |

### Carousel.Indicator

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"dots" \| "stretch"` | `"stretch"` | Morph style. |
| `size` | `"sm" \| "md"` | `"md"` | Dot size. |
| `maxVisible` | `number` | `7` | Dots drawn at most. |
| `interactive` | `boolean` | `true` | Tapping a dot selects its item (reason `indicator`). |
| `dotStyles` | `PageIndicatorStyles` | — | Dot colors and sizes. |
| `part` | `CarouselPart` | `"indicator"` | Style slot for its layout. |

### PageIndicator.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `count` | `number` | required | Required. Number of pages. |
| `label` | `string` | required | Required. Spoken and agent name. |
| `value` | `number` | — | Controlled page. |
| `defaultValue` | `number` | `0` | Initial page when uncontrolled. |
| `onValueChange` | `(index, details: CarouselChangeDetails) => void` | — | Reason `indicator`; `preventDefault()` declines. |
| `disabled` | `boolean` | `false` | Ignores taps and adjustments. |
| `positionLabel` | `(position, count) => string` | `"2 / 5"` | Spoken value per page. |
| `variant` | `"dots" \| "stretch"` | `"stretch"` | Morph style. |
| `size` | `"sm" \| "md"` | `"md"` | Dot size. |
| `maxVisible` | `number` | `7` | Dots drawn at most. |
| `interactive` | `boolean` | `true` | Tap and adjust select a page. |
| `loop` | `boolean` | `false` | Next and previous wrap around. |
| `direction` | `"auto" \| "ltr" \| "rtl"` | `"auto"` | Layout direction. |
| `api` | `Controller<PageIndicatorActions>` | — | From `pageIndicatorPrimitive.createApi()`. |
| `agentId` | `string` | — | Agent identity. |
| `styles` | `PageIndicatorStyles` | — | Parts `root`, `dot`, `activeDot`. |
| `layout` | `LayoutStyleProps` | — | Layout of the indicator. |

## Controller API

```tsx
import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { Button } from "nitro-blocks/button";
import { Carousel, carouselPrimitive } from "nitro-blocks/carousel";

const items = [{ id: "a" }, { id: "b" }];

export function Photos() {
  const [api] = useState(carouselPrimitive.createApi);
  return (
    <>
      <Carousel.Root label="Photos" items={items} getKey={(item) => item.id} renderItem={(item) => <Text>{item.id}</Text>} api={api} />
      <Button.Root label="Next photo" variant="secondary" onPress={() => void api.current?.next()} />
    </>
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| `select` | `(index: number, source?: ActionSource) => ChangeStatus` | Moves with `motion.spring.smooth` (reason `command`). `unavailable` for an index outside the items. A far jump starts next to the destination instead of streaming every item past. |
| `next` | `(source?: ActionSource) => ChangeStatus` | The next item; wraps forward with `loop`, otherwise `unavailable` at the end. |
| `previous` | `(source?: ActionSource) => ChangeStatus` | The previous item. |
| `play` | `(source?: ActionSource) => ActionStatus` | Resumes autoplay; `unavailable` without `autoplayInterval`. |
| `pause` | `(source?: ActionSource) => ActionStatus` | Pauses autoplay. |

`PageIndicator.Root` takes `pageIndicatorPrimitive.createApi()` with `select`, `next` and `previous`.

The geometry helpers the strip uses are exported for tests and custom hosts: `carouselGeometry` lays items out and computes their resting offsets, `snapOffset` is the resting offset of a repeated-strip index, and `nearestVirtual` picks the repeated-strip index a loop moves to.

## Styles

```tsx
import { Text } from "nitro-ui-renderer";
import { Carousel, carouselStyles, pageIndicatorStyles, type CarouselStyles, type PageIndicatorStyles } from "nitro-blocks/carousel";

const styles: CarouselStyles = {
  item: (context) => ({
    ...carouselStyles.item?.(context),
    style: { background: context.state.selected ? context.tokens.colors.accentSoft : context.tokens.colors.surface, cornerRadius: 24 },
  }),
};
const dots: PageIndicatorStyles = {
  activeDot: (context) => ({ ...pageIndicatorStyles.activeDot?.(context), style: { background: context.tokens.colors.accent } }),
};
const items = [{ id: "a" }];

export function StyledPhotos() {
  return (
    <Carousel.Root label="Photos" items={items} getKey={(item) => item.id} renderItem={(item) => <Text>{item.id}</Text>} styles={styles}>
      <Carousel.Viewport />
      <Carousel.Indicator dotStyles={dots} />
    </Carousel.Root>
  );
}
```

Carousel parts: `root`, `viewport` (its `layout.height` is the strip height), `item`, `indicator`. Resolvers receive `state: { index, count, disabled, playing, selected }`; `selected` is per item for `item`. Custom children opt in with `useCarouselPart(props, "item")`. Indicator parts: `root`, `dot` (inactive color and dot size), `activeDot` (active color and pill length), with `state: { index, count, disabled }`.

## Accessibility

- **Adjustable** (default): the carousel is one VoiceOver element with the adjustable trait, named by `label`; its value is the item's `itemLabel` and `positionLabel`. Swiping up or down moves one item (reason `accessibility`); double tap calls `onItemPress`. TalkBack sees a seek control with scroll forward and backward actions and the same state description. The linked indicator is hidden from both, since the carousel already says where it is.
- **Items**: each item's content stays reachable. The three-finger swipe (VoiceOver) and TalkBack's scroll actions page; moving focus to an item that is off screen scrolls it into place and selects it. The linked indicator is an adjustable element of its own.
- Autoplay never runs while VoiceOver or TalkBack is on.
- A tap on a dot plays the selection haptic; swipes, autoplay, agent and API moves do not.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `select` | `index: number` | On the carousel (component `Carousel`, role `group`, value = index, range = items, options = `itemLabel`s up to 100 items). Waits for a controlled owner. |
| `next` / `previous` | none | Reason `command`. |
| `play` / `pause` | none | Autoplay; `unavailable` without an interval. |

`PageIndicator.Root` registers as component `PageIndicator`, role `group`, with `select`, `next` and `previous`.

## Platform notes

On iOS the strip is a `UIScrollView` whose release picks the next item from the finger's velocity, so the system deceleration lands on it. On Android the strip runs its own drag, velocity tracking, edge rubber band and spring. On both, programmatic moves, autoplay, effects and the linked indicator run natively without JavaScript per frame. In adjustable mode, TalkBack reads the carousel as a seek control with scroll actions.
