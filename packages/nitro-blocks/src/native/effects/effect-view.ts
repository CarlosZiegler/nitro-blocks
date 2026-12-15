import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeEffectView } from "./NativeEffectView.nitro";

/** The shader an effect host draws. */
export type EffectKind =
  | "borderBeam"
  | "orb"
  | "voiceGlow"
  | "voiceRing"
  | "liquidMetal"
  | "generation"
  | "gooey";

/** Props of the shared native effect host. See `NativeEffectView` for what each one means. */
export type NativeEffectProps = SharedViewProps & {
  effect: EffectKind;
  colors: readonly ColorValue[];
  animated: boolean;
  stage?: number;
  transition?: number;
  speed?: number;
  strength?: number;
  extent?: number;
  shapeRadius?: number;
  lineWidth?: number;
  inset?: number;
  level?: number;
  bands?: readonly number[];
  audioMode?: "manual" | "playback";
  audioSource?: string;
  audioPlaying?: boolean;
  audioLoop?: boolean;
  audioChannel?: string;
  onAudioState?: (state: string) => void;
  attack?: number;
  release?: number;
  count?: number;
  index?: number;
  dark?: boolean;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitEffectView: { view: NativeEffectView; props: NativeEffectProps };
  }
}

/** One native shader surface; every effect family renders through it. */
export const EffectHost = registerView("KitEffectView", () => new NativeEffectView(), {
  ...viewPropsSetters,
  effect: (view, value) => {
    view.effect = value;
  },
  colors: (view, value) => {
    view.colors = value.map((color) => processColor(color));
  },
  animated: (view, value) => {
    view.animated = value;
  },
  stage: (view, value) => {
    view.stage = value ?? 0;
  },
  transition: (view, value) => {
    view.transition = value ?? 0;
  },
  speed: (view, value) => {
    view.speed = value ?? 1;
  },
  strength: (view, value) => {
    view.strength = value ?? 1;
  },
  extent: (view, value) => {
    view.extent = value ?? 0;
  },
  shapeRadius: (view, value) => {
    view.shapeRadius = value ?? 0;
  },
  lineWidth: (view, value) => {
    view.lineWidth = value ?? 1;
  },
  inset: (view, value) => {
    view.inset = value ?? 0;
  },
  level: (view, value) => {
    view.level = value ?? 0;
  },
  bands: (view, value) => {
    view.bands = value ? [...value] : [];
  },
  audioMode: (view, value) => {
    view.audioMode = value ?? "manual";
  },
  audioSource: (view, value) => {
    view.audioSource = value ?? "";
  },
  audioPlaying: (view, value) => {
    view.audioPlaying = value ?? false;
  },
  audioLoop: (view, value) => {
    view.audioLoop = value ?? false;
  },
  audioChannel: (view, value) => {
    view.audioChannel = value ?? "";
  },
  onAudioState: (view, value) => {
    view.onAudioState = value;
  },
  attack: (view, value) => {
    view.attack = value ?? 0.08;
  },
  release: (view, value) => {
    view.release = value ?? 0.3;
  },
  count: (view, value) => {
    view.count = value ?? 1;
  },
  index: (view, value) => {
    view.index = value ?? 0;
  },
  dark: (view, value) => {
    view.dark = value ?? false;
  },
});
