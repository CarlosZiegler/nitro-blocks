---
date: 2026-12-03T18:00:00+01:00
title: "Carousel and image viewer"
tags: ["new-component"]
families: ["carousel", "image-viewer"]
summary: "Carousel pages through items on a native strip with snapping, peeking neighbours, loop, autoplay and a linked page indicator. ImageViewer opens a photo from its thumbnail full screen with pinch and double tap zoom, paging and swipe to dismiss."
---

```tsx
import { Text } from "nitro-ui-renderer";
import { Carousel } from "nitro-blocks/carousel";

<Carousel.Root
  label="Featured trips"
  items={[{ id: "lisbon", city: "Lisbon" }]}
  getKey={(trip) => trip.id}
  itemWidth="85%"
  renderItem={(trip) => <Text>{trip.city}</Text>}
/>;
```

[Explore the carousel](/docs/components/carousel/) · [Explore the image viewer](/docs/components/image-viewer/)
