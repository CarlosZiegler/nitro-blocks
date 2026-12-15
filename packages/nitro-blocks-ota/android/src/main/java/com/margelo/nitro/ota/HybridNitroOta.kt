package com.margelo.nitro.ota

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.net.ConnectivityManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.view.PixelCopy
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import android.util.Log
import com.google.gson.JsonParser
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridApplication
import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer
import java.io.File
import java.io.FileNotFoundException
import java.lang.ref.WeakReference

object NitroOtaInitializer : NitroActivityInitializer {
  override fun onCreate(activity: NitroActivity) {
    NitroOtaRuntime.initialize(activity.applicationContext)
    NitroOtaRuntime.attach(activity)
    activity.lifecycle.addObserver(LifecycleEventObserver { _, event ->
      if (event == Lifecycle.Event.ON_START) NitroOtaRuntime.service?.emit(OtaNotice("foreground"))
    })
  }
}

object NitroOtaRuntime {
  @Volatile internal var service: OtaService? = null
    private set
  private var initialized = false
  @Volatile internal var applicationContext: Context? = null
    private set
  // Main-thread state of an in-process reload started by applyNow().
  private var activity: WeakReference<NitroActivity>? = null
  private val main = Handler(Looper.getMainLooper())
  private var reload: ReloadPresentation? = null
  private val proofObserver = object : OtaObserver {
    override fun receive(notice: OtaNotice) {
      Log.i("NitroOTA", "${notice.type} ${notice.updateId.orEmpty()} ${notice.detail.orEmpty()}".trimEnd())
    }
  }

  private val nativeListeners = mutableListOf<(String, String?, String?) -> Unit>()
  private val nativeObserver = object : OtaObserver {
    override fun receive(notice: OtaNotice) {
      val current = synchronized(nativeListeners) { nativeListeners.toList() }
      for (listener in current) listener(notice.type, notice.updateId, notice.code ?: notice.detail)
    }
  }
  @Volatile private var embeddedSha256: String? = null

  /**
   * Receives every OTA notice natively, before JavaScript exists: (type, updateId, detail).
   * Failure details are stable codes such as `quarantined`, `network` or `other`. Listeners added
   * before the activity initializer runs are attached when the service starts.
   */
  fun addNativeListener(listener: (String, String?, String?) -> Unit) {
    synchronized(nativeListeners) { nativeListeners.add(listener) }
  }

  /** The OTA update this process launched, after `selectReleaseBundle`. Null for the embedded bundle. */
  val launchUpdateId: String? get() = service?.launchedBundle?.first

  /**
   * SHA-256 of the launched bundle after `selectReleaseBundle`: the OTA bundle's digest, or the
   * embedded bundle's digest recorded in `nitro-ota.json`.
   */
  val launchBundleSha256: String?
    get() {
      val service = service ?: return null
      return service.launchedBundle?.second ?: embeddedSha256
    }

  val runtimeFingerprint: String? get() = service?.scope?.runtimeFingerprint

  val channel: String? get() = service?.scope?.channel

  @Synchronized internal fun initialize(context: Context) {
    if (initialized) return
    initialized = true
    applicationContext = context
    try {
      val data = context.assets.open("nitro-ota.json").bufferedReader().use { it.readText() }
      val configuration = OtaConfiguration.parse(data, context.packageName)
      if (configuration.publicKeys.isNotEmpty()) {
        val root = File(context.noBackupFilesDir, "nitro-ota")
        embeddedSha256 = embeddedDigest(data)
        service = OtaService(configuration, OtaStore(root, configuration.scope)).also {
          if (configuration.testOnlyLoopback) it.observe(proofObserver)
          it.observe(nativeObserver)
        }
      }
    } catch (_: FileNotFoundException) {
      // Debug and apps without the resource have no OTA configuration.
    } catch (error: Exception) {
      Log.w("NitroOTA", "OTA storage or configuration unavailable", error)
    }
  }

  private fun embeddedDigest(data: String): String? = runCatching {
    JsonParser.parseString(data).asJsonObject.getAsJsonObject("embedded").get("sha256").asString.lowercase()
  }.getOrNull()?.takeIf { Regex("[0-9a-f]{64}").matches(it) }

  internal fun attach(activity: NitroActivity) {
    if (this.activity?.get() !== activity) reload?.close()
    this.activity = WeakReference(activity)
  }

  fun selectReleaseBundle(): File? {
    reload?.bundleSelected()
    return try {
      service?.selectBundle()
    } catch (error: Exception) {
      Log.w("NitroOTA", "Could not record the launch", error)
      null
    }
  }

  /** Reloads the JavaScript runtime in this process behind a snapshot of the current screen. Main thread only. */
  internal fun applyNow(): Boolean {
    if (Looper.myLooper() !== Looper.getMainLooper() || reload != null) return false
    val service = service ?: return false
    val activity = activity?.get()?.takeUnless { it.isFinishing || it.isDestroyed } ?: return false
    if (AndroidHost.reload == null || !service.prepareReload()) return false
    val attempt = ReloadPresentation(activity.window.decorView, activity.lifecycle, main, ::firstScreenPresented) { selected ->
      reload = null
      // An abandoned reload must restore the outgoing runtime and unblock downloads.
      if (!selected) service.cancelReload()
    }
    reload = attempt
    attempt.start()
    capture(activity) { snapshot ->
      if (attempt.showSnapshot(snapshot)) {
        try {
          // NitroActivity replaces the runtime on a later main-thread message.
          HybridApplication.reloadRuntime()
        } catch (error: Exception) {
          Log.w("NitroOTA", "Could not reload the JavaScript runtime", error)
          attempt.close()
        }
      }
    }
    return true
  }

  private fun capture(activity: Activity, done: (Bitmap?) -> Unit) {
    val decor = activity.window.decorView
    val bitmap = try {
      Bitmap.createBitmap(decor.width, decor.height, Bitmap.Config.ARGB_8888)
    } catch (_: IllegalArgumentException) {
      return done(null)
    }
    try {
      PixelCopy.request(activity.window, bitmap, { result ->
        if (result == PixelCopy.SUCCESS) done(bitmap) else {
          bitmap.recycle()
          done(null)
        }
      }, main)
    } catch (_: IllegalArgumentException) {
      bitmap.recycle()
      done(null)
    }
  }

  fun firstScreenPresented() {
    try {
      service?.firstScreenPresented()
    } catch (error: Exception) {
      Log.w("NitroOTA", "Could not confirm the launch", error)
    }
  }

  fun releaseBundleDidFail() {
    try {
      service?.launchFailed()
    } catch (error: Exception) {
      Log.w("NitroOTA", "Could not record the failure", error)
    }
  }
}

class HybridNitroOta : HybridNitroOtaSpec() {
  private val service = NitroOtaRuntime.service
  // Events stop at a runtime that an in-process reload is replacing.
  private val generation = service?.generation ?: 0
  private val listeners = mutableMapOf<Double, Callback.Arity1<OtaEvent, Unit>>()
  private var nextSubscription = 0.0
  private val observer = object : OtaObserver {
    override fun receive(notice: OtaNotice) {
      if (service?.generation != generation) return
      val live = synchronized(listeners) { listeners.values.toList() }
      val event = OtaEvent(notice.type, notice.updateId, notice.detail, notice.progress)
      for (listener in live) listener.callAndForget(event)
    }
  }

  init {
    service?.observe(observer)
  }

  companion object : HybridNitroOtaSpec.Companion {
    override fun constructor(): HybridNitroOta = HybridNitroOta()
  }

  override fun check(): Promise<OtaUpdate?> = Promise.parallel { service?.check()?.update() }

  override fun downloadAndStage(): Promise<OtaUpdate?> = Promise.parallel { service?.downloadAndStage()?.update() }

  override fun getStatus(): OtaStatus {
    val status = service?.status()
    return OtaStatus(
      status?.enabled ?: false, status?.channel, status?.pendingUpdate?.update(), status?.fingerprint, status?.launch, status?.staged, status?.healthy,
      status?.pendingAttempt?.toDouble(), status?.sequence?.toDouble() ?: 0.0, status?.installId,
    )
  }

  override fun getConditions(): OtaConditions {
    val context = NitroOtaRuntime.applicationContext ?: return OtaConditions(null, null)
    val lowPower = context.getSystemService(PowerManager::class.java)?.isPowerSaveMode
    val metered = try {
      context.getSystemService(ConnectivityManager::class.java)?.isActiveNetworkMetered
    } catch (_: SecurityException) {
      // The app can omit ACCESS_NETWORK_STATE.
      null
    }
    return OtaConditions(lowPower, metered)
  }

  override fun markReady(updateId: String): Boolean = service?.markReady(updateId) ?: false

  override fun applyNow(): Boolean = NitroOtaRuntime.applyNow()

  override fun addListener(listener: Callback<(event: OtaEvent) -> Unit>): Double = synchronized(listeners) {
    val id = ++nextSubscription
    listeners[id] = listener as Callback.Arity1<OtaEvent, Unit>
    id
  }

  override fun removeListener(subscription: Double) {
    synchronized(listeners) { listeners.remove(subscription) }
  }
}

private fun OtaManifest.update() =
  OtaUpdate(id, sequence.toDouble(), rollbackTarget, channel, createdAt, size.toDouble(), metadataJson)
