package com.margelo.nitro.foldable

/** What [MonitorCore] asks the platform to do. Every call happens on the main thread. */
internal interface MonitorEffects<Owner : Any> {
  /** Start window-layout tracking for [owner]: its own tracker listener and layout listener. */
  fun startTracking(owner: Owner)
  /** Stop exactly what [startTracking] started for [owner]; never another owner's listeners. */
  fun stopTracking(owner: Owner)
  /** Register or unregister the hinge sensor. Returns whether it now runs. */
  fun setSensor(running: Boolean): Boolean
  /** Call [MonitorCore.oneShotTimedOut] after a short delay, unless cancelled. */
  fun scheduleOneShotTimeout()
  fun cancelOneShotTimeout()
}

/**
 * Who tracks the window and when the hinge sensor runs, free of Android types so it can be tested
 * on the JVM. NitroUI recreates the Activity on fold and unfold, and the new Activity can start
 * before the old one stops, so every lifecycle callback names its owner and stale owners are ignored.
 *
 * The sensor runs only while the current owner is started and someone needs it: an angle observer,
 * or a single reading that tells a closed device apart. That reading gives up after a timeout.
 */
internal class MonitorCore<Owner : Any>(private val effects: MonitorEffects<Owner>, var hasSensor: Boolean = false) {
  var owner: Owner? = null
    private set
  var started = false
    private set
  var sensorRunning = false
    private set
  var oneShotPending = false
    private set
  var hingeAngle: Float? = null
    private set
  private var angleMatchesLayout = false
  val angleForLayout: Float?
    get() = if (angleMatchesLayout) hingeAngle else null
  private var trackedOwner: Owner? = null
  private var angleObservers = 0

  fun bind(next: Owner) {
    if (owner === next) return
    owner?.let { release(it) }
    owner = next
    started = false
    angleMatchesLayout = false
    sync()
  }

  fun onStart(source: Owner) {
    if (source !== owner) return
    started = true
    if (trackedOwner !== source) {
      trackedOwner?.let { effects.stopTracking(it) }
      angleMatchesLayout = false
      effects.startTracking(source)
      trackedOwner = source
    }
    sync()
  }

  fun onStop(source: Owner) {
    if (source !== owner) return
    started = false
    if (trackedOwner === source) {
      effects.stopTracking(source)
      trackedOwner = null
    }
    clearOneShot()
    sync()
  }

  fun onDestroy(source: Owner) {
    if (source !== owner) return
    onStop(source)
    owner = null
  }

  fun addAngleObserver() {
    angleObservers++
    clearOneShot()
    sync()
  }

  fun removeAngleObserver() {
    if (angleObservers > 0) angleObservers--
    sync()
  }

  fun onWindowLayoutInfo(changed: Boolean) {
    // A streaming sensor only emits on change. Its last sample stays current even if the
    // layout arrives later and the hinge has already stopped moving.
    if (changed && !(sensorRunning && angleObservers > 0)) angleMatchesLayout = false
    requestOneShot()
  }

  /** One sensor reading after a layout change, only when nothing streams the angle already. */
  fun requestOneShot() {
    if (!hasSensor || !started || angleObservers > 0 || oneShotPending) return
    oneShotPending = true
    effects.scheduleOneShotTimeout()
    sync()
  }

  fun onSensorReading(angle: Float): Boolean {
    val changed = !angleMatchesLayout || hingeAngle != angle
    hingeAngle = angle
    angleMatchesLayout = true
    if (oneShotPending) {
      clearOneShot()
      sync()
    }
    return changed
  }

  fun oneShotTimedOut() {
    if (!oneShotPending) return
    oneShotPending = false
    sync()
  }

  private fun release(previous: Owner) {
    if (trackedOwner === previous) {
      effects.stopTracking(previous)
      trackedOwner = null
    }
    started = false
    clearOneShot()
  }

  private fun clearOneShot() {
    if (!oneShotPending) return
    oneShotPending = false
    effects.cancelOneShotTimeout()
  }

  private fun sync() {
    val wanted = hasSensor && started && (angleObservers > 0 || oneShotPending)
    if (wanted == sensorRunning) return
    sensorRunning = if (wanted) effects.setSensor(true) else { effects.setSensor(false); false }
  }
}
