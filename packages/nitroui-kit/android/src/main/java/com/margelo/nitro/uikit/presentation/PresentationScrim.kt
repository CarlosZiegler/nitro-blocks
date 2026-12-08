package com.margelo.nitro.uikit

import android.annotation.SuppressLint
import android.app.Dialog
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.view.Choreographer
import android.view.View
import android.view.Window
import android.view.WindowManager
import java.util.function.Consumer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * A spring that drives one value toward a target on the display's frames. Retargeting keeps the
 * current value and velocity, so an open interrupted by a close reverses without a jump.
 */
internal class PresentationSpring(private val onChange: (Float) -> Unit) : Choreographer.FrameCallback {
  var value = 0f
    private set
  private var velocity = 0f
  private var target = 0f
  private var stiffness = 1f
  private var damping = 1f
  private var lastFrame = 0L
  private var arrived: (() -> Unit)? = null
  var isRunning = false
    private set

  fun animate(to: Float, duration: Double, dampingRatio: Double, arrived: (() -> Unit)? = null) {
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
    arrived = null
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

/**
 * The overlay a kit presentation draws behind its content: a dim color, a blur of the screen
 * behind with an optional tint, or nothing. It never moves; the presentation sets [progress]
 * from 0 to 1. TalkBack skips it; back and the escape gesture still dismiss.
 *
 * The blur belongs to the presentation's own window (the platform's blur-behind, API 31+), so it
 * never touches the app's views or their render effects, and stacked presentations each keep
 * their own. Where the device turns cross-window blur off, or below API 31, it draws a dim.
 */
@SuppressLint("ViewConstructor")
internal class PresentationScrim(context: Context) : View(context) {
  private var style = ScrimStyle.DIM
  private var color = Color.TRANSPARENT
  private var fallback = Color.TRANSPARENT
  private var radius = 0f
  private var window: Window? = null
  private var appliedRadius = -1
  private var blurListener: Consumer<Boolean>? = null
  private var blurEnabled = false

  var progress = 0f
    set(value) {
      field = value
      render()
    }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  /** Taps reach [onPress]; the overlay never takes focus. */
  fun setOnPress(onPress: () -> Unit) {
    setOnClickListener { onPress() }
    isFocusable = false
    isFocusableInTouchMode = false
  }

  /** [color] and [fallback] are 0xRRGGBBAA. [window] is the presentation's own window. */
  fun configure(style: ScrimStyle, color: Double?, fallback: Double?, material: ScrimMaterial, intensity: Double, window: Window?) {
    this.style = style
    this.color = argb(color) ?: Color.TRANSPARENT
    this.fallback = argb(fallback) ?: Color.argb(102, 0, 0, 0)
    val materialRadius = when (material) {
      ScrimMaterial.ULTRATHIN -> 10f
      ScrimMaterial.THIN -> 16f
      ScrimMaterial.REGULAR -> 24f
      ScrimMaterial.THICK -> 32f
    }
    radius = materialRadius * intensity.coerceIn(0.0, 1.0).toFloat() * resources.displayMetrics.density
    if (this.window !== window) {
      release()
      this.window = window
      watchBlurSupport()
    }
    render()
  }

  /** Stop following the device's blur setting and clear this window's blur. */
  fun release() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      blurListener?.let { context.getSystemService(WindowManager::class.java)?.removeCrossWindowBlurEnabledListener(it) }
      setBlurRadius(0)
    }
    blurListener = null
    blurEnabled = false
    appliedRadius = -1
  }

  private fun watchBlurSupport() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || window == null) return
    val manager = context.getSystemService(WindowManager::class.java) ?: return
    val listener = Consumer<Boolean> { enabled ->
      blurEnabled = enabled
      render()
    }
    blurListener = listener
    blurEnabled = manager.isCrossWindowBlurEnabled
    manager.addCrossWindowBlurEnabledListener(context.mainExecutor, listener)
  }

  private fun render() {
    val shown = progress.coerceIn(0f, 1f)
    val blurring = style == ScrimStyle.BLUR && blurEnabled
    val base = when {
      style == ScrimStyle.NONE -> Color.TRANSPARENT
      style == ScrimStyle.BLUR && !blurring -> fallback
      else -> color
    }
    setBackgroundColor(Color.argb((Color.alpha(base) * shown).toInt(), Color.red(base), Color.green(base), Color.blue(base)))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setBlurRadius(if (blurring) (radius * shown).toInt() else 0)
  }

  private fun setBlurRadius(value: Int) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || value == appliedRadius) return
    val target = window ?: return
    appliedRadius = value
    // Only the window's own attributes change, and only when the whole-pixel radius does.
    if (value > 0) target.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
    else target.clearFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
    target.attributes = target.attributes.apply { blurBehindRadius = value }
  }

  private fun argb(rgba: Double?): Int? {
    val value = rgba?.toLong()?.toInt() ?: return null
    return (value ushr 8) or (value shl 24)
  }
}

/** A full-screen dialog window whose back and Escape go to [back] instead of cancelling at once. */
internal class ScrimDialog(context: Context, theme: Int) : Dialog(context, theme) {
  var back: (() -> Unit)? = null

  @Deprecated("Dialog still routes back and Escape here on every API level.")
  @Suppress("DEPRECATION")
  override fun onBackPressed() {
    val handler = back
    if (handler != null) handler() else super.onBackPressed()
  }
}
