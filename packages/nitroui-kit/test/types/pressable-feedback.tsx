import { Text } from "nitro-ui-renderer";
import {
  PressableFeedback,
  pressableFeedbackPrimitive,
  usePressableFeedbackPart,
  type PressableFeedbackProps,
} from "../../src/components/pressable-feedback";

const styles = {
  root: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.card } }),
  highlight: ({ tokens, variant }) => ({ style: { background: variant === "highlight" ? tokens.colors.accent : undefined } }),
} satisfies PressableFeedbackProps["styles"];

<PressableFeedback.Root label="Open album" onPress={() => {}}>
  <Text>{"Album"}</Text>
</PressableFeedback.Root>;
<PressableFeedback.Root
  label="Open album"
  feedback="highlight"
  styles={styles}
  onPress={(details) => details.source}
  onLongPress={() => {}}
  longPressLabel="Show options"
  longPressDuration={0.4}
  role="link"
>
  <Text>{"Album"}</Text>
</PressableFeedback.Root>;

const api = pressableFeedbackPrimitive.createApi();
api.current?.press("agent");
api.current?.longPress();

// @ts-expect-error Pressable content needs one spoken name.
<PressableFeedback.Root onPress={() => {}}><Text>{"Album"}</Text></PressableFeedback.Root>;
// @ts-expect-error A long press needs its assistive action name.
<PressableFeedback.Root label="Album" onLongPress={() => {}}><Text>{"Album"}</Text></PressableFeedback.Root>;
// @ts-expect-error Feedback looks are scale, highlight, opacity and none.
<PressableFeedback.Root label="Album" feedback="ripple"><Text>{"Album"}</Text></PressableFeedback.Root>;
// @ts-expect-error The role is button or link.
<PressableFeedback.Root label="Album" role="checkbox"><Text>{"Album"}</Text></PressableFeedback.Root>;
// @ts-expect-error Styles name the root and the highlight only.
<PressableFeedback.Root label="Album" styles={{ label: () => ({}) }}><Text>{"Album"}</Text></PressableFeedback.Root>;
// @ts-expect-error The controller's press takes a source.
api.current?.press("touch");

function CustomPart() {
  usePressableFeedbackPart({ part: "highlight" }, "root");
  // @ts-expect-error Another family's part cannot attach.
  usePressableFeedbackPart({ part: "icon" }, "root");
}
