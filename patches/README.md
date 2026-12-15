# NitroUI 0.6.1 patches

pnpm applies these patches at install time. Keep all SDK packages on the same
release and use its exact Nitro Core and Nitrogen pins. The example hashes
the patch files into its OTA runtime fingerprint, so ship a new native build
before targeting it with an update.

## Bundler

- `staticFramework.ts` exposes the split fingerprint and the chunk factory
  helper used by the source-map regression test. The index map uses the
  SDK's own zero-based chunk offsets. The SDK handles hidden maps and the
  combined map requested through `sourceMapOutput`.
- `release.ts` exports `bundleStaticApplication` to skip Static Hermes C
  generation for an app-only build. A full build also writes the fingerprint
  as the final comment in the C file for the example's OTA descriptor.
  When `NITRO_UI_SOURCE_MAP_DIR` is set, both builds save the Hermes and
  indexed JS maps as `<bytecode-sha256>.{hbc,js}.map` outside the app.
  Nitro Ship composes this pair without source contents. Its OTA command
  calls the split directly to inventory assets before invoking hermesc.

## Renderer

- `AssetFonts.swift` exposes the renderer's Debug font cache through
  `NitroUIAssetFonts.fontNamed:` for the kit's native text hosts.
- `NativeListCollectionView.swift` uses declared row dimensions before binding,
  estimates unspecified dimensions and invalidates layout when sizes change.
  `NativeListCell.swift` preserves explicit dimensions during reuse.
- `HybridListView.kt` includes dimension changes in the Android diff and
  measures against the current constraints while the portal frame catches up.
- `TextMeasurement.kt` allows one pixel of rounding slack at fractional
  densities without exceeding Android's measurement limits.

## Runtime

- `NitroUIAppDelegate.swift` selects bytecode on Release launch and reload.
  It and `NitroUISceneDelegate.swift` report evaluation and mount failures
  to OTA and Observe before the runtime terminates.
- `NitroActivity.kt` retains the selection across Activity recreation, clears
  it on reload and reports startup failures before rethrowing. A null file
  keeps the SDK's direct asset evaluation for the embedded bundle.

## Glass

`HybridNativeLiquidGlassView.swift` applies tint and scheme together after
prop updates to keep glass and foreground colors in sync.
