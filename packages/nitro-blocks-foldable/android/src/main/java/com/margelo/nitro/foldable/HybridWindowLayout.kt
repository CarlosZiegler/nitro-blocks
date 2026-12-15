package com.margelo.nitro.foldable

import android.content.Context
import android.graphics.Rect
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.View
import androidx.core.util.Consumer
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo
import androidx.window.layout.WindowMetricsCalculator
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer

/** Binds every new NitroActivity, so fold tracking survives Activity recreation on fold and unfold. */
object NitroFoldableInitializer : NitroActivityInitializer {
  override fun onCreate(activity: NitroActivity) {
    WindowMonitor.bind(activity)
  }
}

/**
 * The window state of the current NitroActivity. Jetpack WindowManager reports folds that cross the
 * window; the hinge angle sensor tells a closed device (cover display) from one whose window does not
 * span the fold. Everything runs on the main thread, where NitroUI runs JavaScript.
 */
internal object WindowMonitor {
  private const val CLOSED_BELOW = 30f
  private const val FLAT_ABOVE = 150f
  private const val ONE_SHOT_TIMEOUT_MS = 1000L

  private val main = Handler(Looper.getMainLooper())
  private var lifecycleObserver: DefaultLifecycleObserver? = null
  private var layoutInfo: WindowLayoutInfo? = null
  private var hingeSensor: Sensor? = null
  private var sensorManager: SensorManager? = null
  private var sensorListener: SensorEventListener? = null
  private var lastState: NativeWindowState? = null
  private var scheduled = false

  private val stateObservers = mutableMapOf<Int, (NativeWindowState) -> Unit>()
  private val angleObservers = mutableMapOf<Int, (HingeAngleReading) -> Unit>()
  private var nextObserver = 0

  /** The listeners one Activity registered, so stopping it never touches another Activity's. */
  private class Tracking(
    val adapter: WindowInfoTrackerCallbackAdapter,
    val consumer: Consumer<WindowLayoutInfo>,
    val layoutChange: View.OnLayoutChangeListener,
  )
  private val tracking = mutableMapOf<NitroActivity, Tracking>()

  private val oneShotTimeout: Runnable = Runnable { core.oneShotTimedOut() }

  private val core: MonitorCore<NitroActivity> = MonitorCore(object : MonitorEffects<NitroActivity> {
    override fun startTracking(owner: NitroActivity) {
      val adapter = WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(owner))
      val consumer = Consumer<WindowLayoutInfo> { info ->
        // A listener of an Activity that is no longer current can still deliver one last update.
        if (core.owner !== owner || !core.started) return@Consumer
        val changed = layoutInfo != info
        layoutInfo = info
        core.onWindowLayoutInfo(changed)
        scheduleUpdate()
      }
      val layoutChange = View.OnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
        if (core.owner === owner && (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop)) scheduleUpdate()
      }
      adapter.addWindowLayoutInfoListener(owner, { task -> main.post(task) }, consumer)
      owner.window.decorView.addOnLayoutChangeListener(layoutChange)
      tracking[owner] = Tracking(adapter, consumer, layoutChange)
      core.requestOneShot()
      scheduleUpdate()
    }

    override fun stopTracking(owner: NitroActivity) {
      val entry = tracking.remove(owner) ?: return
      entry.adapter.removeWindowLayoutInfoListener(entry.consumer)
      owner.window?.decorView?.removeOnLayoutChangeListener(entry.layoutChange)
    }

    override fun setSensor(running: Boolean): Boolean {
      val sensor = hingeSensor ?: return false
      val manager = sensorManager ?: return false
      if (!running) {
        sensorListener?.let { manager.unregisterListener(it) }
        sensorListener = null
        return false
      }
      val listener = createSensorListener()
      // The hinge angle sensor reports on change, so registering delivers the current angle at once.
      val registered = manager.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_UI, main)
      if (registered) sensorListener = listener
      return registered
    }

    override fun scheduleOneShotTimeout() {
      main.removeCallbacks(oneShotTimeout)
      main.postDelayed(oneShotTimeout, ONE_SHOT_TIMEOUT_MS)
    }

    override fun cancelOneShotTimeout() {
      main.removeCallbacks(oneShotTimeout)
    }
  })

  private fun createSensorListener() = object : SensorEventListener {
    override fun onSensorChanged(event: SensorEvent) {
      if (sensorListener !== this) return
      val angle = event.values.firstOrNull() ?: return
      if (!core.onSensorReading(angle)) return
      val reading = HingeAngleReading(angle.toDouble(), hingeStatus())
      for (observer in angleObservers.values.toList()) observer(reading)
      scheduleUpdate()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
  }

  fun bind(next: NitroActivity) {
    val previous = core.owner
    if (previous === next) return
    // Remove the previous Activity's observer, so its late onStop cannot reach the new Activity.
    lifecycleObserver?.let { observer -> previous?.lifecycle?.removeObserver(observer) }
    layoutInfo = null
    if (sensorManager == null) {
      val manager = next.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
      sensorManager = manager
      // Emulators expose the sensor without declaring the system feature, so ask for the sensor itself.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        hingeSensor = manager?.getDefaultSensor(Sensor.TYPE_HINGE_ANGLE)
      }
      core.hasSensor = hingeSensor != null
    }
    core.bind(next)
    val observer = object : DefaultLifecycleObserver {
      override fun onStart(owner: LifecycleOwner) = core.onStart(next)
      override fun onStop(owner: LifecycleOwner) = core.onStop(next)
      override fun onDestroy(owner: LifecycleOwner) {
        owner.lifecycle.removeObserver(this)
        if (core.owner === next) {
          lifecycleObserver = null
          layoutInfo = null
        }
        core.onDestroy(next)
      }
    }
    lifecycleObserver = observer
    next.lifecycle.addObserver(observer)
  }

  fun observeState(observer: (NativeWindowState) -> Unit): () -> Unit {
    val id = ++nextObserver
    stateObservers[id] = observer
    return { stateObservers.remove(id) }
  }

  fun observeAngle(observer: (HingeAngleReading) -> Unit): () -> Unit {
    val id = ++nextObserver
    angleObservers[id] = observer
    core.addAngleObserver()
    return {
      if (angleObservers.remove(id) != null) core.removeAngleObserver()
    }
  }

  fun currentAngle(): HingeAngleReading? = core.hingeAngle?.let { HingeAngleReading(it.toDouble(), hingeStatus()) }

  fun currentState(): NativeWindowState = computeState().also { lastState = it }

  private fun folds(): List<FoldingFeature> = layoutInfo?.displayFeatures?.filterIsInstance<FoldingFeature>().orEmpty()

  private fun hingeStatus(fold: FoldingFeature? = folds().firstOrNull()): HingeStatus {
    // The tracker supplies the fold's geometry. Some devices report its new state a layout
    // later, so a current sensor sample wins when one is available.
    val angle = core.angleForLayout
    if (angle != null) {
      return when {
        angle < CLOSED_BELOW -> HingeStatus.CLOSED
        angle > FLAT_ABOVE -> HingeStatus.FULLYOPEN
        else -> HingeStatus.PARTIALLYOPEN
      }
    }
    return when (fold?.state) {
      FoldingFeature.State.HALF_OPENED -> HingeStatus.PARTIALLYOPEN
      FoldingFeature.State.FLAT -> HingeStatus.FULLYOPEN
      else -> HingeStatus.UNKNOWN
    }
  }

  private fun scheduleUpdate() {
    if (scheduled) return
    scheduled = true
    main.post {
      scheduled = false
      val state = computeState()
      if (state == lastState) return@post
      lastState = state
      for (observer in stateObservers.values.toList()) observer(state)
    }
  }

  private fun computeState(): NativeWindowState {
    val current = core.owner
    if (current == null || current.isDestroyed) return lastState ?: emptyState()
    val density = current.resources.displayMetrics.density.toDouble()
    val bounds = WindowMetricsCalculator.getOrCreate().computeCurrentWindowMetrics(current).bounds
    val folds = folds()
    val status = hingeStatus(folds.firstOrNull())
    val features = if (status == HingeStatus.CLOSED) {
      emptyArray()
    } else {
      folds.mapIndexed { index, fold ->
        val halfOpen = if (index == 0) status == HingeStatus.PARTIALLYOPEN else fold.state == FoldingFeature.State.HALF_OPENED
        fold.toDisplayFeature(density, halfOpen)
      }.toTypedArray()
    }
    return NativeWindowState(
      bounds.width() / density,
      bounds.height() / density,
      density,
      status,
      hingeSensor != null || features.isNotEmpty(),
      SystemSizeClass.UNSPECIFIED,
      VerticalBarEdge.UNSPECIFIED,
      features,
      cutouts(current, density),
      if (current.resources.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL) LayoutDirection.RTL else LayoutDirection.LTR,
    )
  }

  private fun cutouts(current: NitroActivity, density: Double): Array<LayoutRect> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return emptyArray()
    val cutout = current.window?.decorView?.rootWindowInsets?.displayCutout ?: return emptyArray()
    return cutout.boundingRects.map { it.toLayoutRect(density) }.toTypedArray()
  }

  private fun emptyState() = NativeWindowState(
    0.0, 0.0, 1.0, HingeStatus.UNKNOWN, false, SystemSizeClass.UNSPECIFIED, VerticalBarEdge.UNSPECIFIED,
    emptyArray(), emptyArray(), LayoutDirection.LTR,
  )
}

private fun Rect.toLayoutRect(density: Double) =
  LayoutRect(left / density, top / density, width() / density, height() / density)

private fun FoldingFeature.toDisplayFeature(density: Double, halfOpen: Boolean): DisplayFeature {
  val full = occlusionType == FoldingFeature.OcclusionType.FULL
  return DisplayFeature(
    if (full) DisplayFeatureKind.HINGE else DisplayFeatureKind.FOLD,
    bounds.toLayoutRect(density),
    LayoutInsets(0.0, 0.0, 0.0, 0.0),
    if (orientation == FoldingFeature.Orientation.HORIZONTAL) FoldOrientation.HORIZONTAL else FoldOrientation.VERTICAL,
    if (halfOpen) FoldState.HALFOPENED else FoldState.FLAT,
    if (full) OcclusionType.FULL else OcclusionType.NONE,
    halfOpen || full || (state == FoldingFeature.State.FLAT && isSeparating),
  )
}

class HybridWindowLayout : HybridWindowLayoutSpec() {
  override fun getState(): NativeWindowState = WindowMonitor.currentState()

  override fun observeState(onChange: Callback<(state: NativeWindowState) -> Unit>): Callback<() -> Unit> {
    val stop = WindowMonitor.observeState { state -> onChange.callOnUI(state) }
    return Callback.native { stop() }
  }

  override fun getHingeAngle(): HingeAngleReading? = WindowMonitor.currentAngle()

  override fun observeHingeAngle(onChange: Callback<(reading: HingeAngleReading) -> Unit>): Callback<() -> Unit> {
    val stop = WindowMonitor.observeAngle { reading -> onChange.callOnUI(reading) }
    return Callback.native { stop() }
  }

  companion object : HybridWindowLayoutSpec.Companion {
    override fun constructor() = HybridWindowLayout()
  }
}
