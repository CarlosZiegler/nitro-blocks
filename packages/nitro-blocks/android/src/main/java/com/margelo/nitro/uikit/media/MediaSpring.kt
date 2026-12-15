package com.margelo.nitro.uikit

import android.graphics.Color
import android.view.Choreographer
import java.lang.ref.WeakReference
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * A spring for one scalar on the display's frames: a scroll offset, a transition progress, a page
 * position. Retargeting keeps the current value and velocity, so an interrupted move continues
 * from where it is on screen.
 */
internal class MediaSpring(private val onChange: (Float) -> Unit) : Choreographer.FrameCallback {
  var value = 0f
    private set
  var velocity = 0f
    private set
  var target = 0f
    private set
  private var stiffness = 1f
  private var damping = 1f
  private var lastFrame = 0L
  private var arrived: (() -> Unit)? = null
  var isRunning = false
    private set

  /** `velocity` is in units per second; null keeps the current velocity. */
  fun animate(
    from: Float? = null,
    to: Float,
    velocity: Float? = null,
    duration: Double,
    dampingRatio: Double,
    arrived: (() -> Unit)? = null,
  ) {
    if (from != null) value = from
    if (velocity != null) this.velocity = velocity
    target = to
    this.arrived = arrived
    val omega = (2 * PI / max(duration, 0.01)).toFloat()
    stiffness = omega * omega
    damping = 2 * dampingRatio.coerceIn(0.05, 2.0).toFloat() * omega
    if (!isRunning) {
      isRunning = true
      lastFrame = 0L
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  fun set(to: Float) {
    stop()
    value = to
    target = to
    velocity = 0f
    onChange(value)
  }

  fun stop() {
    if (isRunning) Choreographer.getInstance().removeFrameCallback(this)
    isRunning = false
    arrived = null
    velocity = 0f
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!isRunning) return
    val elapsed = if (lastFrame == 0L) 1f / 60f else ((frameTimeNanos - lastFrame) / 1e9f).coerceIn(0f, 1f / 20f)
    lastFrame = frameTimeNanos
    var remaining = elapsed
    val substep = 1f / 480f
    while (remaining > 0f) {
      val dt = min(substep, remaining)
      val force = -stiffness * (value - target) - damping * velocity
      velocity += force * dt
      value += velocity * dt
      remaining -= dt
    }
    val scale = max(abs(target), 1f)
    if (abs(value - target) < 0.0005f * scale && abs(velocity) < 0.01f * scale) {
      value = target
      val done = arrived
      stop()
      onChange(value)
      done?.invoke()
      return
    }
    onChange(value)
    Choreographer.getInstance().postFrameCallback(this)
  }
}

/** A page position a carousel shares with the page indicators of the same link id. */
internal data class StripPosition(val progress: Float, val count: Int, val loops: Boolean)

internal interface StripPositionObserver {
  fun stripMoved(position: StripPosition)
}

/** Native-only link between a carousel and its page indicators. Runs on the main looper. */
internal object StripLinks {
  private class Entry {
    var last: StripPosition? = null
    val observers = mutableListOf<WeakReference<StripPositionObserver>>()
  }

  private val entries = HashMap<String, Entry>()

  fun publish(id: String, position: StripPosition) {
    if (id.isEmpty()) return
    val entry = entries.getOrPut(id) { Entry() }
    if (entry.last == position) return
    entry.last = position
    entry.observers.removeAll { it.get() == null }
    for (observer in entry.observers.toList()) observer.get()?.stripMoved(position)
  }

  fun observe(id: String, observer: StripPositionObserver) {
    if (id.isEmpty()) return
    val entry = entries.getOrPut(id) { Entry() }
    if (entry.observers.none { it.get() === observer }) entry.observers.add(WeakReference(observer))
    entry.last?.let(observer::stripMoved)
  }

  fun stopObserving(id: String, observer: StripPositionObserver) {
    val entry = entries[id] ?: return
    entry.observers.removeAll { it.get() == null || it.get() === observer }
    prune(id)
  }

  fun retire(id: String) {
    entries[id]?.last = null
    prune(id)
  }

  private fun prune(id: String) {
    val entry = entries[id] ?: return
    if (entry.last == null && entry.observers.isEmpty()) entries.remove(id)
  }
}

/** A `0xRRGGBBAA` number from JavaScript as an Android color int. */
internal fun rgbaToArgb(value: Double): Int {
  val rgba = value.toLong() and 0xffffffffL
  return ((rgba ushr 8) or ((rgba and 0xff) shl 24)).toInt()
}

internal fun blendColors(from: Int, to: Int, amount: Float): Int {
  val t = amount.coerceIn(0f, 1f)
  fun channel(a: Int, b: Int) = (a + (b - a) * t).toInt()
  return Color.argb(
    channel(Color.alpha(from), Color.alpha(to)),
    channel(Color.red(from), Color.red(to)),
    channel(Color.green(from), Color.green(to)),
    channel(Color.blue(from), Color.blue(to)),
  )
}
