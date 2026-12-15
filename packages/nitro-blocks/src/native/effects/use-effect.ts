import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ColorValue } from "nitro-ui-renderer";
import type { Controller } from "../../core";
import { useShallowStable } from "../../parts";
import { reducedMotionFor, useTheme } from "../../theme";
import { effectAnimates, effectColors, type EffectTone } from "./model";

export type EffectAppearance = {
  tone: EffectTone;
  colors?: readonly ColorValue[];
  paused?: boolean;
  reducedMotion?: boolean;
};

/**
 * What every effect family reads from the theme: four stable colors, whether motion is reduced
 * (a local `true` can only add to the theme's), whether the clock runs and the scheme.
 */
export function useEffectAppearance({ tone, colors, paused, reducedMotion: local }: EffectAppearance) {
  const theme = useTheme();
  const { tokens } = theme;
  const custom = useShallowStable([...(colors ?? [])]);
  const palette = useMemo(
    () => effectColors(tokens.colors, tokens.chart, tone, custom),
    [tokens.colors, tokens.chart, tone, custom],
  );
  const reducedMotion = reducedMotionFor(theme, local);
  return {
    theme,
    tokens,
    palette,
    reducedMotion,
    animated: effectAnimates(reducedMotion, paused),
    dark: theme.scheme === "dark",
  };
}

/**
 * Attaches a controller whose `getState` reads the latest committed state.
 * The initializer runs only when creating the controller. Actions should read state
 * through `read` and delegate to stable callbacks for changing behavior.
 */
export function useEffectController<State, Actions extends { getState(): State }>(
  state: State,
  api: Controller<Actions> | undefined,
  initialize: (read: () => State) => Actions,
) {
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  });
  const [controller] = useState(() => initialize(() => latest.current));
  useLayoutEffect(() => api?.attach(controller), [api, controller]);
}
