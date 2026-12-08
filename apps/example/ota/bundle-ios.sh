#!/bin/sh
set -eu

if [ "$CONFIGURATION" != Debug ]; then
  # Rolldown's static split depends on its working directory.
  cd "$NITRO_PROJECT_ROOT"
fi
"$NITRO_BUN_BINARY" "$NITRO_CLI_PATH" bundle --root "$NITRO_PROJECT_ROOT" --xcode
resources="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH"
if [ "$CONFIGURATION" != Debug ]; then
  "$NITRO_BUN_BINARY" "$NITRO_PROJECT_ROOT/ota/descriptor.ts" ios \
    "$resources/main.hbc" "$DERIVED_FILE_DIR/NitroUIFramework.c" \
    "$DERIVED_FILE_DIR/NitroUIImages.xcassets" "$resources/nitro-ota.json" "$PRODUCT_BUNDLE_IDENTIFIER"
  # Writes nitro-observe.json from local configuration or the simulator test override.
  "$NITRO_BUN_BINARY" "$NITRO_PROJECT_ROOT/observe/resource.ts" ios "$resources/nitro-observe.json"
else
  rm -f "$resources/nitro-observe.json"
fi
