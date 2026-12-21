# nitro-blocks-foldable

> **In progress.** The API may change, and iOS support comes first. The [Foldables guide](https://nitroblocks.dev/docs/foldables/#install) shows whether a release is on npm.

Window size classes, fold posture, hinge status and reserved regions for [NitroUI](https://nitro-ui.com) apps on iPhone Duo, Galaxy Z Fold and Z Flip, Pixel Fold and two-screen devices. A bare Nitro module with Swift and Kotlin implementations, no React Native.

## Install

When `npm view nitro-blocks-foldable version` prints a version, install the release in your app:

```sh
bun add nitro-blocks-foldable
```

Before the first npm release, pack the module in a checkout of [nitro-blocks](https://github.com/CarlosZiegler/nitro-blocks) and install the archive. `npm pack` generates the Nitro bindings, which a `file:` install of the directory would leave out. Run these commands in your app:

```sh
# Build and pack the module in a checkout of nitro-blocks next to your app
(cd ../nitro-blocks && pnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks-foldable... && cd packages/nitro-blocks-foldable && npm pack)
mkdir -p vendor
cp ../nitro-blocks/packages/nitro-blocks-foldable/nitro-blocks-foldable-0.1.0.tgz vendor/
bun add ./vendor/nitro-blocks-foldable-0.1.0.tgz
```

Rebuild the native project. Android registers `NitroFoldableInitializer` through the package's `nitroUI.android.activityInitializer` entry; iOS needs no setup.

## Usage

```tsx
import { useHingeAngle, usePosture, useWindowLayout, useWindowSizeClass } from "nitro-blocks-foldable";

const posture = usePosture(); // "flat" | "book" | "tabletop" | "closed" | "unknown"
const { width, height, isWide } = useWindowSizeClass();
const hinge = useWindowLayout((layout) => layout.hinge); // the fold, in window points or dp
const angle = useHingeAngle({ enabled: animating }); // motion and haptics only, never layout
```

There is no provider. Every hook shares one native observer, and the first render reads the state synchronously. `getWindowLayout()` and `subscribeWindowLayout()` serve code outside React.

On devices without a hinge, the layout reports `isFoldable: false`, `posture: "flat"` and one window pane. `useHingeAngle()` returns `null`. Size classes remain available when the native window is measured.

## API

| Field | Meaning |
| --- | --- |
| `windowSize`, `scale`, `orientation` | The app window, not the screen. |
| `widthSizeClass` | `compact` < 600, `medium` < 840, `expanded` < 1200, `large` < 1600, else `extraLarge`. An iOS compact trait wins. |
| `heightSizeClass` | `compact` < 480, `medium` < 900, else `expanded`. |
| `posture` | `closed` on the cover display, `book` or `tabletop` while half open, `flat` otherwise, `unknown` when a hinge exists but its state does not. |
| `hingeStatus` | `closed`, `partiallyOpen`, `fullyOpen` or `unknown`. |
| `isFoldable`, `isSpanning`, `isSeparating` | The device folds; a fold crosses the window; content should stay off it. |
| `hinge`, `foldOrientation`, `occlusionType` | The fold that matters for layout. |
| `panes` | The window split around a separating fold, each pane clear of the fold and its margins. |
| `verticalBarEdge` | Where iPhone Duo puts the vertical bar: `leading`, `trailing` or `unspecified`. |
| `displayFeatures`, `occlusions` | Every fold, plus cameras, the Dynamic Island and cutouts. |

| Hook | Returns |
| --- | --- |
| `useWindowLayout(selector?)` | The layout, or the selected value compared shallowly. |
| `usePosture()` | The posture. |
| `useWindowSizeClass()` | `{ width, height, isWide }`. |
| `useHingeAngle({ enabled })` | `{ angle, status }` in degrees, or `null`. The native stream runs only while enabled. |

## Platform notes

- **iOS**: reads the key window of the active window scene, never `UIScreen.main`. On iOS 27.1 and later it uses `UIView.reservedRegions(kind: .division, options: .includeInactive)` for the fold, `.occlusion` for cameras, `UIHingeInteraction` for the hinge status and `UITraitCollection.verticalBarEdge`, behind `#if canImport(UIKit, _version: 9127.1)` and `#available(iOS 27.1, *)`. Older SDKs and systems report a flat window with size classes. A partially open hinge marks the fold as separating, as on Android. The hinge interaction tracks the coarse status while at least one hook is subscribed. The angle reaches JavaScript while `useHingeAngle` is enabled.
- **Android**: `NitroFoldableInitializer` binds each new `NitroActivity`, so tracking survives Activity recreation on fold and unfold. Jetpack WindowManager 1.5.1 (`WindowInfoTrackerCallbackAdapter`, `WindowMetricsCalculator`) reports folds that cross the window. A one-shot `TYPE_HINGE_ANGLE` reading (API 30+) supplies the physical posture when available. It detects a closed device below 30° and can resolve a posture change before the tracker updates the fold state. The sensor streams only while `useHingeAngle` is enabled. Samsung Flex Mode is `HALF_OPENED` with a horizontal fold: `tabletop`.

## Testing

```ts
import { mockWindowLayout, setMockWindowLayout, resetMockWindowLayout } from "nitro-blocks-foldable/testing";

setMockWindowLayout("foldTabletop"); // hooks and getWindowLayout() now report this preset
mockWindowLayout("duoBook").panes; // the derived layout, without installing anything
resetMockWindowLayout();
```

Presets: `phone`, `duoClosed`, `duoFlat`, `duoBook`, `duoTabletop`, `foldClosed`, `foldFlat`, `foldBook`, `foldTabletop`, `flipFlat`, `flipTabletop`, `dualScreen`.

## Related

- Fold-aware layout primitives: [`nitro-blocks/foldable`](../nitro-blocks/src/foldable/index.ts).
- Guide: [Foldables & iPhone Duo](https://nitroblocks.dev/docs/foldables/).

## License

MIT
