import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeFintechKey } from "./NativeFintechKey.nitro";
import { NativeMoneyDisplay, type MoneyDisplayContent } from "./NativeMoneyDisplay.nitro";
import { NativePasscodeDots, type PasscodeDotsContent } from "./NativePasscodeDots.nitro";
import { NativeSlideConfirm, type SlideAppearance } from "./NativeSlideConfirm.nitro";
import { NativeActivityList, type ActivityAppearance } from "./NativeActivityList.nitro";

import { diffActivityData, type ActivityData } from "../../components/activity-list/data";

type Host = Omit<SharedViewProps, "children">;
type Colors<T, K extends keyof T> = Omit<T, K> & Record<K, ColorValue>;
type KeyProps = Host & {
  label: string;
  glyph: string;
  disabled: boolean;
  repeats: boolean;
  reducedMotion: boolean;
  foreground: ColorValue;
  background: ColorValue;
  pressedScale: number;
  pressIn: number;
  release: number;
  onKey: (repeated: boolean, fromTouch: boolean) => void;
};
type MoneyProps = Host & {
  reducedMotion: boolean;
  duration: number;
  compact?: boolean;
  content: Colors<MoneyDisplayContent, "color">;
};
type DotsProps = Host & {
  reducedMotion: boolean;
  duration: number;
  privacy: boolean;
  coverColor: ColorValue;
  onDeactivate: () => void;
  content: Colors<PasscodeDotsContent, "activeColor" | "inactiveColor" | "errorColor">;
};
type SlideProps = Host & {
  appearance: Colors<
    SlideAppearance,
    "foreground" | "track" | "fill" | "thumb" | "thumbForeground"
  >;
  onConfirm: (fromTouch: boolean) => boolean;
};
type ActivityProps = Host & {
  sections: ActivityData;
  appearance: Colors<
    ActivityAppearance,
    | "background"
    | "foreground"
    | "muted"
    | "surface"
    | "separator"
    | "success"
    | "warning"
    | "danger"
  >;
  onSelect?: (id: string) => void;
  onEndReached?: () => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitFintechKey: { view: NativeFintechKey; props: KeyProps };
    KitMoneyDisplay: { view: NativeMoneyDisplay; props: MoneyProps };
    KitPasscodeDots: { view: NativePasscodeDots; props: DotsProps };
    KitSlideConfirm: { view: NativeSlideConfirm; props: SlideProps };
    KitActivityList: { view: NativeActivityList; props: ActivityProps };
  }
}

export const FintechKeyHost = registerView("KitFintechKey", () => new NativeFintechKey(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  glyph: (view, value) => {
    view.glyph = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  repeats: (view, value) => {
    view.repeats = value;
  },
  reducedMotion: (view, value) => {
    view.reducedMotion = value;
  },
  foreground: (view, value) => {
    view.foreground = processColor(value);
  },
  background: (view, value) => {
    view.background = processColor(value);
  },
  pressedScale: (view, value) => {
    view.pressedScale = value;
  },
  pressIn: (view, value) => {
    view.pressIn = value;
  },
  release: (view, value) => {
    view.release = value;
  },
  onKey: (view, value) => {
    view.onKey = value;
  },
});

export const MoneyDisplayHost = registerView("KitMoneyDisplay", () => new NativeMoneyDisplay(), {
  ...viewPropsSetters,
  reducedMotion: (view, value) => {
    view.reducedMotion = value;
  },
  duration: (view, value) => {
    view.duration = value;
  },
  compact: (view, value) => {
    view.compact = value ?? false;
  },
  content: (view, value) => {
    view.content = { ...value, color: processColor(value.color) };
  },
});

export const PasscodeDotsHost = registerView("KitPasscodeDots", () => new NativePasscodeDots(), {
  ...viewPropsSetters,
  reducedMotion: (view, value) => {
    view.reducedMotion = value;
  },
  duration: (view, value) => {
    view.duration = value;
  },
  privacy: (view, value) => {
    view.privacy = value;
  },
  coverColor: (view, value) => {
    view.coverColor = processColor(value);
  },
  onDeactivate: (view, value) => {
    view.onDeactivate = value;
  },
  content: (view, value) => {
    view.content = {
      ...value,
      activeColor: processColor(value.activeColor),
      inactiveColor: processColor(value.inactiveColor),
      errorColor: processColor(value.errorColor),
    };
  },
});

export const SlideConfirmHost = registerView("KitSlideConfirm", () => new NativeSlideConfirm(), {
  ...viewPropsSetters,
  appearance: (view, value) => {
    view.appearance = {
      ...value,
      foreground: processColor(value.foreground),
      track: processColor(value.track),
      fill: processColor(value.fill),
      thumb: processColor(value.thumb),
      thumbForeground: processColor(value.thumbForeground),
    };
  },
  onConfirm: (view, value) => {
    view.onConfirm = value;
  },
});

const activitySnapshots = new WeakMap<NativeActivityList, ActivityData>();

export const ActivityListHost = registerView("KitActivityList", () => new NativeActivityList(), {
  ...viewPropsSetters,
  sections: (view, value) => {
    const previous = activitySnapshots.get(view);
    if (previous === value) return;
    const { order, changes, removals } = diffActivityData(previous ?? [], value);
    if (order || changes.length || removals.length) view.updateData(order, changes, removals);
    activitySnapshots.set(view, value);
  },
  appearance: (view, value) => {
    view.appearance = {
      ...value,
      background: processColor(value.background),
      foreground: processColor(value.foreground),
      muted: processColor(value.muted),
      surface: processColor(value.surface),
      separator: processColor(value.separator),
      success: processColor(value.success),
      warning: processColor(value.warning),
      danger: processColor(value.danger),
    };
  },
  onSelect: (view, value) => {
    view.onSelect = value;
  },
  onEndReached: (view, value) => {
    view.onEndReached = value;
  },
});
