# VoiceGlow

VoiceGlow is light that rises from the bottom edge of a composer, a recording pill or a whole screen as the person speaks or as audio plays, and gathers into a beam that sweeps side to side while the reply is worked out. Pass a manual `level` (and optional four-band `bands`) from your own audio meter, or set `audioSource` to `playback` mode to analyse a playing audio file natively across low, mid and high frequency bands. Use `VoiceRing` for a compact, centered voice indicator.

The glow is a native shader (Metal on iOS, AGSL on Android 13+). The level eases natively with a fast attack and a slower release, so the app can report levels at its meter's own rate. It draws behind its children, stops off screen and in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and holds its lobes still under Reduce Motion while still brightening with the voice.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { View } from "nitro-ui-renderer";
import { VoiceGlow } from "nitroui-kit/voice-glow";
import { useTheme } from "nitroui-kit/theme";

export function ListeningComposer({ level }: { level: number }) {
  const { tokens } = useTheme();
  return (
    <VoiceGlow.Root level={level} radius={tokens.radius.card} layout={{ height: 120, justifyContent: "flex-end", padding: tokens.spacing.md }}>
      <View layout={{ height: 48 }} style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.full }} />
    </VoiceGlow.Root>
  );
}
```

For a full-screen voice mode, place a root absolutely along the bottom edge: `layout={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 200 }}`.

## Anatomy

```tsx
import { VoiceGlow } from "nitroui-kit/voice-glow";

<VoiceGlow.Root level={0.4}>
  {/* the composer drawn above the glow */}
</VoiceGlow.Root>
```

| Part | Description |
| --- | --- |
| `Root` | The native glow, filling its own layout, with any children drawn above it. |

## Props

### VoiceGlow.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `level` | `number` | `0` | Audio level from the app, 0 to 1. |
| `bands` | `VoiceAudioBands` | — | Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1) for manual audio sources. |
| `audioSource` | `VoiceAudioSource` | `{ mode: "manual" }` | Audio source mode: `manual` (props) or `playback` (analyses native playback across four frequency bands). |
| `status` | `"listening" \| "processing"` | `"listening"` | Follow the voice or sweep while the reply forms. |
| `reach` | `number` | `0.6` | Height reached at full level, as a fraction of the root (0.1 to 1). |
| `tone` | `"accent" \| "neutral" \| "spectrum"` | `"spectrum"` | Color source. |
| `colors` | `readonly ColorValue[]` | — | One to four colors across the glow. Overrides `tone`. |
| `strength` | `number` | `1` | Opacity, 0 to 1. |
| `speed` | `number` | `1` | Clock multiplier for the lobes and the sweep. |
| `attack` | `number` | `0.06` | Seconds to rise with the voice. |
| `release` | `number` | `0.28` | Seconds to fall back. |
| `paused` | `boolean` | `false` | Holds the lobes still. |
| `reducedMotion` | `boolean` | theme | `true` holds the lobes still; `false` cannot override the theme. |
| `radius` | `number` | `0` | Corner radius the glow is clipped to. |
| `styles` | `VoiceGlowProps["styles"]` | — | Style resolver for `root`. |
| `api` | `Controller<VoiceGlowActions>` | — | Attached controller. |
| `label` | `string` | — | Name for the agent registry only; screen readers never hear the glow. |
| `agentId` | `string` | — | Registers a read-only agent entry. Without it the glow stays out of the registry. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | — | Content drawn above the glow. |

## Variants and sizes

There is one size, `fill`: the glow takes the root's layout. `reach` sets how far up it can climb at full level, as a fraction of the height (default 0.6). `tone` is `spectrum` (default), `accent` or `neutral`; `colors` takes one to four colors of your own. `strength` sets the opacity and `speed` the pace of the drifting lobes and the sweep.

## States

`status` is `listening` (follows `level`; at 0 a thin line rests at the edge) or `processing` (a beam sweeps side to side). The change blends over `motion.duration.slow`. `attack` and `release` set how many seconds the glow takes to rise and to fall most of the way (defaults 0.06 and 0.28). `paused` holds the lobes still. Reduce Motion holds the lobes and the sweep still, but the glow keeps brightening and dimming with the voice.

## Controlled

`level` and `status` are controlled by the app. Report the level from your audio session's meter (10 to 30 times a second is plenty), or pass `audioSource={{ mode: "playback", source: "narration.m4a", playing: true }}` to analyse audio playback natively on iOS (`AVAudioEngine`) and Android (`MediaExtractor`/`MediaCodec` + `AudioTrack`) without per-frame JavaScript or microphone permissions.

Playback follows what is audible, not what was decoded. A call, an alarm or another app taking audio focus pauses it and resumes it afterwards; unplugging headphones pauses it until `playing` goes false and back to true. Pass `onStateChange` in the playback source to learn when playback is `playing`, `interrupted`, `ended` or `failed`, for example to update a play button.

## Customization

`VoiceGlowState` contains `status`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant` (the tone), `size` (`"fill"`) and `state`.

```tsx
import { VoiceGlow } from "nitroui-kit/voice-glow";

<VoiceGlow.Root styles={{ root: ({ tokens }) => ({ layout: { padding: tokens.spacing.md } }) }} />
```

Custom parts inside `VoiceGlow.Root` resolve their styles with `useVoiceGlowPart(props, "root")`.


Wrap the chat composer in voice mode and switch to `processing` while the transcript is sent:

```tsx
import type { ReactNode } from "react";
import { VoiceGlow } from "nitroui-kit/voice-glow";
import { useTheme } from "nitroui-kit/theme";

export function VoiceComposer({ level, sending, composer }: { level: number; sending: boolean; composer: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <VoiceGlow.Root level={level} status={sending ? "processing" : "listening"} radius={tokens.radius.card}>
      {composer}
    </VoiceGlow.Root>
  );
}
```

## Controller API

```tsx
import { voiceGlowPrimitive } from "nitroui-kit/voice-glow";

const api = voiceGlowPrimitive.createApi();
api.current?.getState();
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => VoiceGlowState` | `status`, `animated` and `reducedMotion`. |

## Agent API

Read-only, and only with `agentId`. Role `status`, the name is `label`, the value is `status`, and the state is `{ busy: status === "processing" }`.

## Accessibility

The glow is decorative: it is not an accessibility element and does not take touches, so the composer or the microphone button inside keeps its own name and state. Say "Listening" with the control that started recording, not with the glow.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal fragment shader behind the children, on `CADisplayLink` up to 60 Hz. | AGSL `RuntimeShader` (Android 13+) behind the children, on the `Choreographer`. Android 12 and older draw a gradient whose height follows the level. |
| Pausing | No frames off screen, hidden or in the background, or once the level settles under Reduce Motion; 30 Hz in Low Power Mode or a serious thermal state. | No frames detached, hidden or off screen; 30 Hz in Battery Saver or a severe thermal status. |

Inspired by [libraries.dev](https://libraries.dev/voice).

## Related

- [VoiceRing](../voice-ring/README.md)
- [ThinkingOrb](../thinking-orb/README.md)
