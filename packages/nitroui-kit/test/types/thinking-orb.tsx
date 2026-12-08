import { ThinkingOrb, thinkingOrbPrimitive, useThinkingOrbPart, type ThinkingOrbProps } from "../../src/components/thinking-orb";

const api = thinkingOrbPrimitive.createApi();
const styles = {
  root: ({ size, state }) => ({ layout: state.busy && size === "lg" ? { margin: 4 } : {} }),
} satisfies ThinkingOrbProps["styles"];

<ThinkingOrb.Root label="Assistant" busyLabel="Thinking" status="speaking" level={0.4} size="sm" api={api} styles={styles} />;
<ThinkingOrb.Root
  label="Assistant"
  status="speaking"
  bands={[0.2, 0.4, 0.6, 0.8]}
  audioSource={{ mode: "playback", source: "narration.m4a", playing: true }}
/>;
const status: "idle" | "thinking" | "speaking" | undefined = api.current?.getState().status;
void status;

// @ts-expect-error A label is required.
<ThinkingOrb.Root status="thinking" />;
// @ts-expect-error Status is idle, thinking or speaking.
<ThinkingOrb.Root label="Assistant" status="listening" />;
// @ts-expect-error The orb is read-only; it has no controller actions besides getState.
api.current?.setStatus("idle");

function CustomPart() {
  useThinkingOrbPart({ part: "orb" }, "root");
  return null;
}
void CustomPart;
