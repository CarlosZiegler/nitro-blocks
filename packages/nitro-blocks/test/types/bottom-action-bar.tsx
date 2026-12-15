import {
  BottomActionBar,
  bottomActionBarPrimitive,
  type BottomActionBarProps,
} from "../../src/components/bottom-action-bar";

const styles = {
  price: ({ tokens }) => ({
    text: { color: tokens.colors.foreground },
  }),
} satisfies BottomActionBarProps["styles"];

const api = bottomActionBarPrimitive.createApi();
api.current?.press();

<BottomActionBar.Root
  label="Plan"
  price="Yearly"
  actionLabel="Continue"
  rollingValue={96}
  api={api}
  styles={styles}
  onAction={() => {}}
/>;

// @ts-expect-error The primary action is required.
<BottomActionBar.Root label="Plan" actionLabel="Continue" />;
// @ts-expect-error rollingValue is a number.
<BottomActionBar.Root label="Plan" actionLabel="Continue" rollingValue="$96" onAction={() => {}} />;
// @ts-expect-error press takes a source, not a key.
api.current?.press("yearly");
