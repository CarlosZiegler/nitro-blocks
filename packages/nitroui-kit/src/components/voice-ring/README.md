# VoiceRing

VoiceRing is a compact ring of light for voice conversations: three thin loops that drift while `idle`, bend and thicken across lows, mids and highs while `listening`, and run a highlight around themselves while `processing`. Pass a manual `level` (and optional four-band `bands`) from your own meter, or set `audioSource` to `playback` mode to analyse a playing audio file natively on iOS and Android. Use `VoiceGlow` to light up a composer or a screen edge instead.

The ring is a native shader (Metal on iOS, AGSL on Android 13+). The level eases natively with a fast attack and a slower release; status changes blend on the GPU. It stops off screen and in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and holds its shape still under Reduce Motion while still thickening with the voice.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { VoiceRing } from "nitroui-kit/voice-ring";

export function VoiceMode({ level, thinking }: { level: number; thinking: boolean }) {
  return <VoiceRing.Root label="Voice conversation" busyLabel="Thinking" status={thinking ? "processing" : "listening"} level={level} size="lg" />;
}
```

## Anatomy

```tsx
import { VoiceRing } from "nitroui-kit/voice-ring";

<VoiceRing.Root label="Voice conversation" status="listening" level={0.5} />
```

| Part | Description |
| --- | --- |
| `Root` | The accessibility element and the ring's square box. |
| `ring` | The native ring, filling the root. |

## Props

### VoiceRing.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | What the ring stands for, e.g. "Voice conversation". Required. |
| `busyLabel` | `string` | — | Spoken while `processing`. |
| `status` | `"idle" \| "listening" \| "processing"` | `"idle"` | What the conversation is doing. |
| `level` | `number` | `0` | Audio level from the app, 0 to 1. |
| `bands` | `VoiceAudioBands` | — | Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1) for manual audio sources. |
| `audioSource` | `VoiceAudioSource` | `{ mode: "manual" }` | Audio source mode: `manual` (props) or `playback` (analyses native playback across four frequency bands). |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | 64, 120 or 200 points. |
| `tone` | `"accent" \| "neutral" \| "spectrum"` | `"spectrum"` | Color source. |
| `colors` | `readonly ColorValue[]` | — | One to four colors around the ring. Overrides `tone`. |
| `strength` | `number` | `1` | Opacity, 0 to 1. |
| `speed` | `number` | `1` | Clock multiplier for the drift and the highlight. |
| `attack` | `number` | `0.06` | Seconds to open up with the voice. |
| `release` | `number` | `0.28` | Seconds to settle back. |
| `paused` | `boolean` | `false` | Holds the ring still. |
| `reducedMotion` | `boolean` | theme | `true` holds the ring still; `false` cannot override the theme. |
| `styles` | `VoiceRingProps["styles"]` | — | Per-part style resolvers for `root` and `ring`. |
| `api` | `Controller<VoiceRingActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |

## Variants and sizes

`size` is `sm` (64 pt), `md` (120 pt, the default) or `lg` (200 pt); see `voiceRingMetrics` for the box and stroke of each. `tone` is `spectrum` (default), `accent` or `neutral`; `colors` takes one to four colors. `strength` sets the opacity and `speed` the pace.

## States

| `status` | Look | Spoken |
| --- | --- | --- |
| `idle` | A slow drift; `level` is ignored. | `label` |
| `listening` | The loops bend, spread and thicken with `level`. | `label` |
| `processing` | A highlight runs around the ring like a loader. | `label`, busy, `busyLabel` |

Changes blend over `motion.duration.slow`. `attack` and `release` set the level's envelope in seconds (defaults 0.06 and 0.28). `paused` holds the ring still. Reduce Motion stops the drift and the highlight, but the ring keeps thickening with the voice.

## Controlled

`status` and `level` are controlled by the app; report the level from your audio meter at its own rate, or pass `audioSource={{ mode: "playback", source: "narration.m4a", playing: true }}` to analyse audio playback natively across low, mid and high frequency bands.

Playback follows what is audible, not what was decoded. A call, an alarm or another app taking audio focus pauses it and resumes it afterwards; unplugging headphones pauses it until `playing` goes false and back to true. Pass `onStateChange` in the playback source to learn when playback is `playing`, `interrupted`, `ended` or `failed`, for example to update a play button.

## Customization

`VoiceRingState` contains `status`, `busy: boolean`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant` (the tone), `size` and `state`.

```tsx
import { VoiceRing } from "nitroui-kit/voice-ring";

<VoiceRing.Root label="Voice" styles={{ root: ({ tokens }) => ({ layout: { margin: tokens.spacing.md } }) }} />
```

Custom parts inside `VoiceRing.Root` resolve their styles with `useVoiceRingPart(props, "root")`.


In a chat's voice mode, center a large ring and move to `processing` between the end of the person's turn and the assistant's reply:

```tsx
import { VoiceRing } from "nitroui-kit/voice-ring";

export function VoiceTurn({ level, waitingForReply }: { level: number; waitingForReply: boolean }) {
  return <VoiceRing.Root label="Voice conversation" busyLabel="Thinking" status={waitingForReply ? "processing" : "listening"} level={level} size="lg" />;
}
```

## Controller API

```tsx
import { voiceRingPrimitive } from "nitroui-kit/voice-ring";

const api = voiceRingPrimitive.createApi();
api.current?.getState();
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => VoiceRingState` | `status`, `busy`, `animated` and `reducedMotion`. |

## Agent API

Read-only. Role `status`, the name is `label`, the value is `status`, and the state is `{ busy }`.

## Accessibility

The root is one image element named by `label`; while `processing` it is busy and speaks `busyLabel`. The ring is not an element. Pass localized strings.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal fragment shader on `CADisplayLink` up to 60 Hz. | AGSL `RuntimeShader` (Android 13+) on the `Choreographer`. Android 12 and older stroke three circles whose radius and width follow the level. |
| Pausing | No frames off screen, hidden or in the background; 30 Hz in Low Power Mode or a serious thermal state; still when critical. | No frames detached, hidden or off screen; 30 Hz in Battery Saver or a severe thermal status; still when critical. |

Inspired by [libraries.dev](https://libraries.dev/voice-ring).

## Related

- [VoiceGlow](../voice-glow/README.md)
- [ThinkingOrb](../thinking-orb/README.md)
