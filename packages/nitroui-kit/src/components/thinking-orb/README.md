# ThinkingOrb

ThinkingOrb is the face of an assistant: a small orb of light that waits while `idle`, swirls while `thinking` and breathes with the voice while `speaking`. Use it in place of a spinner next to a pending reply, in a voice mode, or at the top of an empty conversation. Use `Progress` for ordinary loading.

The orb is a native shader (Metal on iOS, AGSL on Android 13+). A status change blends from one look to the next on the GPU; the clock, the blend and the voice level all ease natively, so JavaScript only sets props. It stops off screen and in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and holds still under Reduce Motion.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { ThinkingOrb } from "nitroui-kit/thinking-orb";

export function PendingReply({ thinking }: { thinking: boolean }) {
  return <ThinkingOrb.Root label="Assistant" busyLabel="Thinking" status={thinking ? "thinking" : "idle"} size="sm" />;
}
```

## Anatomy

```tsx
import { ThinkingOrb } from "nitroui-kit/thinking-orb";

<ThinkingOrb.Root label="Assistant" busyLabel="Thinking" status="thinking" />
```

| Part | Description |
| --- | --- |
| `Root` | The accessibility element and the orb's square box. |
| `orb` | The native orb, filling the root. |

## Props

### ThinkingOrb.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Who the orb stands for, e.g. the assistant's name. Required. |
| `busyLabel` | `string` | — | Spoken while `thinking`. |
| `status` | `"idle" \| "thinking" \| "speaking"` | `"idle"` | What the assistant is doing. |
| `level` | `number` | `0` | Voice level, 0 to 1, used while `speaking`. |
| `bands` | `VoiceAudioBands` | — | Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1) while `speaking`. |
| `audioSource` | `VoiceAudioSource` | `{ mode: "manual" }` | Audio source mode: `manual` (props) or `playback` (analyses native playback while `speaking`). |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | 20, 40 or 64 points. |
| `tone` | `"accent" \| "neutral" \| "spectrum"` | `"spectrum"` | Color source. |
| `colors` | `readonly ColorValue[]` | — | One to four colors. Overrides `tone`. |
| `speed` | `number` | `1` | Clock multiplier. |
| `strength` | `number` | `1` | Opacity, 0 to 1. |
| `paused` | `boolean` | `false` | Holds the orb still. |
| `reducedMotion` | `boolean` | theme | `true` holds the orb still; `false` cannot override the theme. |
| `styles` | `ThinkingOrbProps["styles"]` | — | Per-part style resolvers for `root` and `orb`. |
| `api` | `Controller<ThinkingOrbActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |

## Variants and sizes

`size` is `sm` (20 pt, inline with text), `md` (40 pt, beside a message, the default) or `lg` (64 pt, an empty conversation or a voice mode); see `thinkingOrbSizes`. `tone` is `spectrum` (default), `accent` or `neutral`; `colors` takes one to four colors of your own. `speed` multiplies the pace and `strength` sets the opacity.

## States

| `status` | Look | Spoken |
| --- | --- | --- |
| `idle` | A slow breath with a quiet swirl. | `label` |
| `thinking` | A faster swirl with a highlight running round the rim. | `label`, busy, `busyLabel` |
| `speaking` | The orb swells with `level` (0 to 1, eased natively with a quick attack and a slower release). | `label` |

Changes blend over `motion.duration.slow`. `paused` holds the orb still. Reduce Motion (or `reducedMotion`) shows a still orb and switches status at once.

## Controlled

`status` and `level` are controlled by the app. Feed `level` from your own audio meter at its usual rate (10 to 30 times a second is plenty), or pass `audioSource={{ mode: "playback", source: "narration.m4a", playing: true }}` while `speaking` to analyse playback lows, mids and highs natively on the display link.

Playback follows what is audible, not what was decoded. A call, an alarm or another app taking audio focus pauses it and resumes it afterwards; unplugging headphones pauses it until `playing` goes false and back to true. Pass `onStateChange` in the playback source to learn when playback is `playing`, `interrupted`, `ended` or `failed`, for example to update a play button.

```tsx
import { ThinkingOrb } from "nitroui-kit/thinking-orb";

export function VoiceAssistant({ level, speaking }: { level: number; speaking: boolean }) {
  return <ThinkingOrb.Root label="Assistant" status={speaking ? "speaking" : "idle"} level={level} size="lg" />;
}
```

## Customization

`ThinkingOrbState` contains `status`, `busy: boolean`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant` (the tone), `size` and `state`.

```tsx
import { ThinkingOrb } from "nitroui-kit/thinking-orb";

<ThinkingOrb.Root label="Assistant" styles={{ root: ({ tokens, state }) => ({ layout: { margin: state.busy ? tokens.spacing.xs : 0 } }) }} />
```

Custom parts inside `ThinkingOrb.Root` resolve their styles with `useThinkingOrbPart(props, "root")`.


Put a small orb in the assistant's pending message bubble and switch it to `idle` once the first tokens arrive:

```tsx
import { Text, View } from "nitro-ui-renderer";
import { ThinkingOrb } from "nitroui-kit/thinking-orb";
import { useTheme } from "nitroui-kit/theme";

export function PendingBubble({ text }: { text?: string }) {
  const { tokens } = useTheme();
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm }}>
      <ThinkingOrb.Root label="Assistant" busyLabel="Thinking" status={text ? "idle" : "thinking"} size="sm" />
      {text ? <Text>{text}</Text> : null}
    </View>
  );
}
```

## Controller API

```tsx
import { thinkingOrbPrimitive } from "nitroui-kit/thinking-orb";

const api = thinkingOrbPrimitive.createApi();
api.current?.getState();
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => ThinkingOrbState` | `status`, `busy`, `animated` and `reducedMotion`. |

## Agent API

Read-only. Role `status`, the name is `label`, the value is `status`, and the state is `{ busy }`.

## Accessibility

The root is one image element named by `label`. While `thinking` it is busy and VoiceOver and TalkBack speak `busyLabel`. The orb itself is not an element. Pass localized `label` and `busyLabel`; the kit ships no strings of its own.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal fragment shader with sphere shading, noise swirl and halo, on `CADisplayLink` up to 60 Hz. | AGSL `RuntimeShader` (Android 13+) on the `Choreographer`. Android 12 and older draw a radial-gradient orb that drifts. |
| Pausing | No frames off screen, hidden or in the background; 30 Hz in Low Power Mode or a serious thermal state; still when critical. | No frames detached, hidden or off screen; 30 Hz in Battery Saver or a severe thermal status; still when critical. |

Inspired by [libraries.dev](https://libraries.dev/orbs).

## Related

- [VoiceGlow](../voice-glow/README.md)
- [VoiceRing](../voice-ring/README.md)
- [GenerationLoader](../generation-loader/README.md)
