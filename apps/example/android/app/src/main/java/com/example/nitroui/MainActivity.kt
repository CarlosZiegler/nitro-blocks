package com.example.nitroui

import android.content.res.Configuration
import android.os.Bundle
import androidx.core.view.doOnPreDraw
import com.margelo.nitro.observe.NitroObserveRuntime
import com.margelo.nitro.ota.NitroOtaRuntime
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitroui.runtime.NitroActivity
import java.io.File

class MainActivity : NitroActivity() {
  private var nightMode = Configuration.UI_MODE_NIGHT_UNDEFINED

  override fun resolveReleaseBundleFile(): File {
    val file = NitroOtaRuntime.selectReleaseBundle() ?: super.resolveReleaseBundleFile()
    NitroObserveRuntime.bundleSelected(NitroOtaRuntime.launchUpdateId, NitroOtaRuntime.launchBundleSha256)
    return file
  }

  override fun releaseBundleDidFail(error: Throwable) {
    NitroOtaRuntime.releaseBundleDidFail()
    // After OTA's own rollback notice, so the queue written here holds both events. The error's
    // text carries the JavaScript stack, recorded as a js_fatal crash of this session.
    NitroObserveRuntime.launchFailed(error.toString())
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // NitroOTA starts in the activity initializers inside super.onCreate; the bundle is selected
    // later, on the first layout pass. Recreation calls start again, which then returns false.
    if (NitroObserveRuntime.start(applicationContext, NitroOtaRuntime.runtimeFingerprint, NitroOtaRuntime.channel)) {
      NitroOtaRuntime.addNativeListener(NitroObserveRuntime::recordOtaNotice)
    }
    nightMode = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
  }

  override fun onStart() {
    super.onStart()
    // A resumed or replacement window can confirm an update whose reload never drew in the old window.
    val decor = window.decorView
    decor.doOnPreDraw {
      decor.post { NitroOtaRuntime.firstScreenPresented() }
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    val next = newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK
    if (next == nightMode) return
    nightMode = next
    // The manifest handles uiMode in place, so switching light and dark keeps this Activity and its
    // navigation stack. Announce the Activity again so NitroUI's hosts do what they do after a
    // recreation: the toolbar, tab bar and screen backgrounds pick up the new theme, and Appearance
    // reports the new scheme.
    val reload = AndroidHost.reload ?: return
    AndroidHost.attach(this, reload)
  }
}
