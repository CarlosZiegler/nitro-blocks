import { useKeyboardInset, useSafeAreaInsets } from "nitro-ui-renderer";

/**
 * The height a docked keyboard covers at the bottom of the screen, or 0 without one. Use it as
 * the bottom margin of a full-height scroll view, so the focused field and the last action can
 * scroll above the keyboard. `useKeyboardInset()` already leaves out the bottom safe area, which
 * the keyboard covers too.
 */
export function useKeyboardCover(): number {
  const inset = useKeyboardInset();
  const { bottom } = useSafeAreaInsets();
  return keyboardCover(inset, bottom);
}

export function keyboardCover(keyboardInset: number, safeAreaBottom: number): number {
  return keyboardInset > 0 ? keyboardInset + safeAreaBottom : 0;
}
