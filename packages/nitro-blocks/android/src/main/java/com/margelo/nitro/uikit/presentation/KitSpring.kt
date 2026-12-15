package com.margelo.nitro.uikit

import android.view.Choreographer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * One value that springs toward a target on the display's frames, for transitions a gesture can
 * take over: retargeting keeps the value and its velocity, so a close that interrupts an open
 * reverses from where the content is, and a released drag continues at the finger's speed.
 */
internal class KitSpring(private val onChange: (Float) -> Unit) : Choreographer.FrameCallback {
  var value = 0f
    private set
  var velocity = 0f
    private set
  var target = 0f
    private set
  private var stiffness = 1f
  private var damping = 1f
  private var lastFrame = 0L
  private var arrival: (() -> Unit)? = null
  var isRunning = false
    private set

  /** Spring to [to] with a perceptual [duration] in seconds; [initialVelocity] is units per second. */
  fun animate(
    to: Float,
    duration: Double,
    dampingRatio: Double,
    initialVelocity: Float? = null,
    arrived: (() -> Unit)? = null,
  ) {
    target = to
    arrival = arrived
    if (initialVelocity != null) velocity = initialVelocity
    val omega = (2 * PI / max(duration, 0.01)).toFloat()
    stiffness = omega * omega
    damping = 2 * dampingRatio.coerceIn(0.05, 2.0).toFloat() * omega
    if (!isRunning) {
      isRunning = true
      lastFrame = 0L
      Choreographer.getInstance().postFrameCallback(this)
    }
  }

  /** Move to [to] now, e.g. while a finger drags, and stop any running spring. */
  fun set(to: Float, arrived: (() -> Unit)? = null) {
    stop()
    target = to
    value = to
    velocity = 0f
    onChange(value)
    arrived?.invoke()
  }

  fun stop() {
    if (isRunning) Choreographer.getInstance().removeFrameCallback(this)
    isRunning = false
    arrival = null
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!isRunning) return
    val elapsed = if (lastFrame == 0L) 1f / 60 else min((frameTimeNanos - lastFrame) / 1e9f, 1f / 20)
    lastFrame = frameTimeNanos
    // Fixed substeps keep the integration stable whatever the refresh rate.
    var remaining = elapsed
    val substep = 1f / 480
    while (remaining > 0f) {
      val dt = min(substep, remaining)
      val force = -stiffness * (value - target) - damping * velocity
      velocity += force * dt
      value += velocity * dt
      remaining -= dt
    }
    if (abs(value - target) < 0.0005f && abs(velocity) < 0.005f) {
      value = target
      velocity = 0f
      val done = arrival
      stop()
      onChange(value)
      done?.invoke()
      return
    }
    onChange(value)
    Choreographer.getInstance().postFrameCallback(this)
  }
}
