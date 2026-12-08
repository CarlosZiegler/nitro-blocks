import {
  SwipeActions,
  swipeActionsGroupPrimitive,
  swipeActionsPrimitive,
  type SwipeActionsProps,
} from "../../src/components/swipe-actions";

const styles = {
  action: ({ state }) => ({
    layout: { width: state.disabled ? 64 : 76 },
  }),
} satisfies SwipeActionsProps["styles"];

const groupApi = swipeActionsGroupPrimitive.createApi();
groupApi.current?.closeAll("api");

const rowApi = swipeActionsPrimitive.createApi();
rowApi.current?.open("trailing", "api");
rowApi.current?.close("api");
rowApi.current?.trigger("archive", "api");
rowApi.current?.collapse("delete", "api");
rowApi.current?.reset("api");

<SwipeActions.Group api={groupApi}>
  <SwipeActions.Root
    label="Message from Alex"
    leading={[{ id: "unread", label: "Unread", tone: "accent" }]}
    trailing={[{ id: "delete", label: "Delete", destructive: true }]}
    variant="filled"
    size="md"
    api={rowApi}
    styles={styles}
  >
    <SwipeActions.Content part="content" />
  </SwipeActions.Root>
</SwipeActions.Group>;

// @ts-expect-error Variant must be filled | soft.
<SwipeActions.Root label="Row" variant="outline" />;
// @ts-expect-error Size must be sm | md | lg.
<SwipeActions.Root label="Row" size="xl" />;
// @ts-expect-error Open edge cannot be an arbitrary string.
<SwipeActions.Root label="Row" openEdge="left" />;
// @ts-expect-error Content must use a valid SwipeActions part.
<SwipeActions.Content part="indicator" />;
// @ts-expect-error open() only accepts leading | trailing.
rowApi.current?.open("none");
