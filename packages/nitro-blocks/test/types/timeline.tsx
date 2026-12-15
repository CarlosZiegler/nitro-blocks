import { Timeline, timelinePrimitive, type TimelineProps } from "../../src/components/timeline";

const styles = {
  title: ({ tokens, state }) => ({
    text: { color: state.current === "delivery" ? tokens.colors.accent : tokens.colors.foreground },
  }),
} satisfies TimelineProps["styles"];

const api = timelinePrimitive.createApi();
api.current?.complete("delivery");

<Timeline.Root
  label="Delivery"
  orientation="horizontal"
  api={api}
  styles={styles}
  items={[{ id: "delivery", title: "Out for delivery", status: "current", time: "2:14 pm" }]}
/>;

// @ts-expect-error Orientation is vertical or horizontal.
<Timeline.Root label="Delivery" orientation="stacked" />;
// @ts-expect-error Status is a known step state.
<Timeline.Item id="delivery" title="Out for delivery" status="open" />;
// @ts-expect-error complete takes a step id.
api.current?.complete(3);
