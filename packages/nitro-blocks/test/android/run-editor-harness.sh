#!/usr/bin/env bash
set -euo pipefail

# The optional Git ref supplies the native code for a red run.
device=${1:?Specify the Android emulator serial}
baseline=${2:-}
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
package_dir=packages/nitro-blocks
kit_dir=$package_dir/android/src/main/java/com/margelo/nitro/uikit
editor_dir=$kit_dir/editing
generated=$package_dir/nitrogen/generated/android/kotlin/com/margelo/nitro/uikit
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}
platform=$sdk/platforms/android-36/android.jar
build_tools=$sdk/build-tools/36.0.0
package_id=com.example.nitro.sdk.editorharness.p$$
work=$(mktemp -d)
installed=false
cleanup() {
  if [[ $installed == true ]]; then adb -s "$device" uninstall "$package_id" >/dev/null || true; fi
  rm -rf "$work"
}
trap cleanup EXIT

cd "$repo"
core=${ANDROIDX_CORE_JAR:-}
if [[ -z $core ]]; then
  cache_dir=${GRADLE_USER_HOME:-$HOME/.gradle}/caches/modules-2/files-2.1/androidx.core/core
  for aar in "$cache_dir"/*/*/*.aar; do
    [[ -f $aar ]] || continue
    unzip -p "$aar" classes.jar > "$work/androidx-core.jar"
    core=$work/androidx-core.jar
  done
fi
[[ -f $core ]] || { echo 'Set ANDROIDX_CORE_JAR or make AndroidX Core available in the Gradle cache.' >&2; exit 1; }

# A fresh checkout has no generated Kotlin specs.
if [[ ! -f $generated/HybridNativeTextEditorSpec.kt || ! -f $generated/HybridNativeTextAreaEditorSpec.kt ]]; then
  (cd "$package_dir" && pnpm exec nitrogen .)
fi

# Stub the Nitro renderer and JS callback boundary. The editors, view, IME and accessibility run
# against Android itself. This harness can run with the platform SDK when the app NDK is absent.
cat > "$work/Host.kt" <<'KOTLIN'
package com.margelo.nitro.renderer

import android.content.Context
import android.widget.EditText

class LayoutNode {
  fun interface Measure { fun measure(width: Float, widthMode: Int, height: Float, heightMode: Int): Long }
  var invalidations = 0
  fun markDirty() { invalidations++ }
}
interface ViewOperations
interface NativeView { val nativeState: ViewState }
class ViewState(val editor: EditText, measure: LayoutNode.Measure) : ViewOperations {
  val layoutNode = LayoutNode()
  fun bind(view: NativeView) {}
}
object AndroidHost { lateinit var context: Context }
KOTLIN
cat > "$work/Callback.kt" <<'KOTLIN'
package com.margelo.nitro.core

class Callback<Fn>(val function: Fn)
fun <Arg, Result> Callback<(Arg) -> Result>.callSync(arg: Arg): Result = function(arg)
fun <Result> Callback<() -> Result>.callSync(): Result = function()
KOTLIN
{
  printf 'package com.margelo.nitro.uikit\nimport com.margelo.nitro.core.Callback\n'
  for editor in HybridNativeTextEditor HybridNativeTextAreaEditor; do
    printf 'abstract class %sSpec {\n' "$editor"
    # The baseline also lacks the layout callback. Keep it out of that bridge's contract.
    if [[ -z $baseline ]]; then rg '^  abstract (var|fun) ' "$generated/${editor}Spec.kt"
    else rg '^  abstract (var|fun) ' "$generated/${editor}Spec.kt" | rg -v 'onLayoutInvalidated'; fi
    printf '  interface Companion { fun constructor(): %s }\n}\n' "$editor"
  done
} > "$work/Spec.kt"

for file in EditorSupport.kt HybridNativeTextEditor.kt HybridNativeTextAreaEditor.kt; do
  if [[ -z $baseline ]]; then cp "$editor_dir/$file" "$work/"
  else git show "$baseline:$editor_dir/$file" > "$work/$file"; fi
done

cat > "$work/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="$package_id">
  <application android:theme="@android:style/Theme.Material.Light.NoActionBar" android:debuggable="true">
    <activity android:name="com.margelo.nitro.uikit.EditorTestActivity" android:exported="true" />
  </application>
  <instrumentation android:name="com.margelo.nitro.uikit.EditorTestRunner" android:targetPackage="$package_id" />
</manifest>
XML

kotlinc "$work"/*.kt "$kit_dir/text/ThemeFont.kt" "$package_dir/test/android/EditorHarness.kt" \
  -classpath "$platform:$core" -include-runtime -d "$work/editor.jar"
mkdir "$work/dex"
"$build_tools/d8" --lib "$platform" --min-api 26 --output "$work/dex" "$work/editor.jar" "$core"
"$build_tools/aapt2" link -I "$platform" --min-sdk-version 26 --target-sdk-version 36 \
  --manifest "$work/AndroidManifest.xml" -o "$work/unsigned.apk"
(cd "$work/dex" && zip -q "$work/unsigned.apk" classes*.dex)
# Sign only this run's APK. The exit trap removes the key with the rest of the harness.
keytool -genkeypair -keystore "$work/debug.keystore" -storepass android -keypass android \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 1 -dname "CN=Android Debug"
"$build_tools/apksigner" sign --ks "$work/debug.keystore" --ks-pass pass:android \
  --out "$work/editor-harness.apk" "$work/unsigned.apk"
adb -s "$device" install "$work/editor-harness.apk"
installed=true
result=$(adb -s "$device" shell am instrument -w -r "$package_id/com.margelo.nitro.uikit.EditorTestRunner")
printf '%s\n' "$result"
[[ $result == *'INSTRUMENTATION_CODE: -1'* ]]
