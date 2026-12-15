import { useLayoutEffect, useSyncExternalStore } from "react";
import { Appearance, useColorScheme } from "nitro-ui-renderer";
import type { Scheme } from "nitro-blocks/theme";
import { launch } from "./launch";
import { isThemePreset, type ThemePreset } from "./theme-presets";

/** `system` follows the device until the person picks a scheme in the example. */
export type SchemeChoice = Scheme | "system";
export type ExampleSettings = { scheme: SchemeChoice; glass: boolean | undefined; preset: ThemePreset };

let state: ExampleSettings = {
  scheme: launch.scheme === "light" || launch.scheme === "dark" ? launch.scheme : "system",
  glass: launch.glass === "off" ? false : undefined,
  preset: isThemePreset(launch.preset) ? launch.preset : "slate",
};
const listeners = new Set<() => void>();

function update(next: Partial<ExampleSettings>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const settings = {
  get: () => state,
  setPreset: (preset: ThemePreset) => update({ preset, glass: undefined }),
  setScheme: (scheme: SchemeChoice) => update({ scheme }),
  /** Flips the scheme currently shown, starting from the resolved system value. */
  toggleScheme: (current: Scheme) => update({ scheme: current === "dark" ? "light" : "dark" }),
  setGlass: (glass: boolean) => update({ glass }),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useSettings(): ExampleSettings {
  return useSyncExternalStore(settings.subscribe, settings.get, settings.get);
}

/** The scheme to render, kept in sync with native controls, pickers and system sheets. */
export function useResolvedScheme(): Scheme {
  const { scheme } = useSettings();
  const system = useColorScheme();
  useLayoutEffect(() => {
    // "auto" drops an earlier override, so native controls and sheets follow the system again.
    Appearance.setColorScheme(scheme === "system" ? "auto" : scheme);
  }, [scheme]);
  return scheme === "system" ? (system === "dark" ? "dark" : "light") : scheme;
}
