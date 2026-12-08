/**
 * The smallest touch target the platform guidelines ask for: 44 pt in the Human Interface
 * Guidelines, 48 dp in Material. Pass `Platform.OS`.
 */
export function minTouchTarget(os: string): number {
  return os === "android" ? 48 : 44;
}
