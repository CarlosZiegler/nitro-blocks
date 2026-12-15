package com.margelo.nitro.observe

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.util.Log
import com.margelo.nitro.core.Promise
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException

/** Native entry points for the app host. They work before JavaScript starts. */
object NitroObserveRuntime {
  @Volatile internal var client: ObserveClient? = null
    private set
  private var started = false

  /**
   * Reads `assets/nitro-observe.json` and starts a session. Without a valid resource the module
   * stays disabled: no files and no network. Returns true on the first call in this process, so
   * the host can register its OTA listener once; Activity recreation calls this again.
   *
   * When enabled, it also chains an uncaught-exception hook (the previous handler always runs after
   * it; no signal handlers) and, on API 30+, reads the exits Android kept for earlier processes.
   */
  @Synchronized
  fun start(context: Context, runtimeFingerprint: String? = null, channel: String? = null): Boolean {
    if (started) return false
    started = true
    val application = context.applicationContext
    try {
      val data = application.assets.open("nitro-observe.json").bufferedReader().use { it.readText() }
      val configuration = parseConfiguration(data) ?: run {
        Log.w(TAG, "nitro-observe.json is invalid; observation is disabled")
        return true
      }
      val app = ObserveAppInfo.make(
        application.packageName, "android", versionName(application), versionCode(application),
        runtimeFingerprint, channel, ObserveFormat.osVersion(Build.VERSION.RELEASE), Build.MODEL,
      ) ?: run {
        Log.w(TAG, "The application id is not a valid app id; observation is disabled")
        return true
      }
      val directory = File(application.noBackupFilesDir, "nitro-observe")
      val created = ObserveClient(
        configuration, app, directory,
        log = { message, error -> Log.w(TAG, message, error) },
        processId = Process.myPid(),
        transport = ObserveHttp,
      )
      client = created
      (application as? Application)?.registerActivityLifecycleCallbacks(ForegroundCallbacks(created))
      val previous = Thread.getDefaultUncaughtExceptionHandler()
      Thread.setDefaultUncaughtExceptionHandler(ObserveUncaughtHandler(previous, created::recordJvmCrash))
      created.recordExitsAsync { ObserveExits.read(application) }
    } catch (_: FileNotFoundException) {
      // Debug builds and apps without the resource are not observed.
    } catch (error: Exception) {
      Log.w(TAG, "Observation is unavailable", error)
    }
    return true
  }

  /** Adapter for NitroOTA's native notices: `NitroOtaRuntime.addNativeListener(NitroObserveRuntime::recordOtaNotice)`. */
  fun recordOtaNotice(type: String, updateId: String?, detail: String?) {
    client?.recordOtaNotice(type, updateId, detail)
  }

  /**
   * Call after the Release bundle has been selected, with the selected OTA update (null for the
   * embedded bundle) and its SHA-256.
   */
  fun bundleSelected(updateId: String?, sha256: String?) {
    client?.bundleSelected(updateId, sha256)
  }

  /**
   * Call from the launcher's fatal evaluation or mount failure callback. Writes synchronously.
   * Pass the error's message (`error.message`) to also record a `js_fatal` crash with its stack.
   */
  @JvmOverloads
  fun launchFailed(error: String? = null) {
    client?.launchFailed(error)
  }

  private fun parseConfiguration(data: String): ObserveConfiguration? {
    val resource = JSONObject(data)
    val endpoint = resource.opt("endpoint") as? String ?: return null
    val ingestKey = resource.opt("ingestKey") as? String ?: return null
    val requireConsent = resource.opt("requireConsent")
    if (requireConsent != null && requireConsent !is Boolean) return null
    val testOnlyLoopback = resource.opt("testOnlyLoopback") == true
    return ObserveConfiguration.make(
      endpoint, ingestKey, requireConsent as? Boolean ?: false, testOnlyLoopback, EMULATOR_HOST,
    )
  }

  private fun versionName(context: Context): String? =
    runCatching { context.packageManager.getPackageInfo(context.packageName, 0).versionName }.getOrNull()

  private fun versionCode(context: Context): String? = runCatching {
    val info = context.packageManager.getPackageInfo(context.packageName, 0)
    if (Build.VERSION.SDK_INT >= 28) info.longVersionCode.toString()
    else @Suppress("DEPRECATION") info.versionCode.toString()
  }.getOrNull()

  private class ForegroundCallbacks(private val client: ObserveClient) : Application.ActivityLifecycleCallbacks {
    override fun onActivityStarted(activity: Activity) = client.foreground()
    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityResumed(activity: Activity) {}
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivityStopped(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {}
  }

  private const val TAG = "NitroObserve"
  /** The emulator's alias for the host, allowed over HTTP only with `testOnlyLoopback`. */
  private const val EMULATOR_HOST = "10.0.2.2"
}

class HybridNitroObserve : HybridNitroObserveSpec() {
  companion object : HybridNitroObserveSpec.Companion {
    override fun constructor(): HybridNitroObserve = HybridNitroObserve()
  }

  override fun setConsent(granted: Boolean) {
    NitroObserveRuntime.client?.setConsent(granted)
  }

  override fun getConsent(): String = NitroObserveRuntime.client?.consent?.wire ?: ObserveConsent.UNSET.wire

  override fun getSessionId(): String? = NitroObserveRuntime.client?.sessionId

  override fun isEnabled(): Boolean = NitroObserveRuntime.client != null

  override fun flush(): Promise<Boolean> {
    val client = NitroObserveRuntime.client ?: return Promise.resolved(false)
    val promise = Promise<Boolean>()
    client.flush { promise.resolve(it) }
    return promise
  }

  override fun recordJsError(name: String, message: String, stack: String, fatal: Boolean) {
    NitroObserveRuntime.client?.recordJsError(name, message, stack, fatal)
  }

  override fun getQueueStats(): ObserveQueueStats {
    val (events, bytes) = NitroObserveRuntime.client?.queueStats() ?: (0 to 0)
    return ObserveQueueStats(events.toDouble(), bytes.toDouble())
  }
}
