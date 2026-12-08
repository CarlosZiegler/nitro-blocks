package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.view.Choreographer
import android.view.View
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Draws one effect and holds any children. A fill (`liquidMetal`, `voiceGlow`) draws below the children,
 * every other effect above them. Android 13+ runs the AGSL program on the hardware canvas;
 * older versions and software canvases use [EffectFallback].
 *
 * Frames come from the Choreographer only while the view is attached, its window is visible,
 * some of it is on screen and something moves. Battery Saver or a warm device halves the rate
 * and a critical thermal state keeps the frame still.
 */
internal class EffectGroup(context: Context) : NitroViewGroup(context) {
  val frame = EffectFrame()
  val motion = EffectMotion()
  var animated = true
  var speed = 1.0
  var strength = 1.0
  var extent = 0.0
  var radiusPoints = 0.0
  var linePoints = 1.0
  var insetPoints = 0.0
  var count = 1.0
  var dark = false
  var effect = ""
  var manualLevel = 0.0
  var manualBands: DoubleArray = DoubleArray(0)
  var audioMode = "manual"
  var audioSource = ""
  var audioPlaying = false
  var audioLoop = false
  var audioChannel = ""
  /** Receives the playback phase (`VoiceAudioState`) whenever it changes. Main thread. */
  var onAudioState: ((String) -> Unit)? = null

  private val audioSubscriberId = EffectAudioHub.makeSubscriberId()
  private val density = context.resources.displayMetrics.density
  private val fallback = EffectFallback()
  private val visibleRect = Rect()
  private val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
  private val thermalListener = if (Build.VERSION.SDK_INT >= 29) {
    PowerManager.OnThermalStatusChangedListener {
      // Critical stops the frame loop. A callback must wake it even if no props change.
      lastPowerCheck = -POWER_CHECK_MILLIS
      requestFrame()
    }
  } else null
  private var time = 0.0
  private var configured = false
  private var lastFrameNanos = 0L
  private var scheduled = false
  private var throttled = false
  private var critical = false
  private var lastPowerCheck = -POWER_CHECK_MILLIS
  private var appliedBlur = -1f

  private val callback = Choreographer.FrameCallback { nanos ->
    scheduled = false
    step(nanos)
  }

  init {
    setWillNotDraw(false)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_AUTO
  }

  /** Applies new props. The first call jumps to the targets instead of easing from zero. */
  fun commit() {
    syncAudio()
    if (!configured) {
      configured = true
      applyAudioTargets()
      motion.settle()
    }
    updateBlur()
    requestFrame()
  }

  private fun syncAudio() {
    EffectAudioHub.update(
      subscriberId = audioSubscriberId,
      context = context,
      mode = audioMode,
      source = audioSource,
      requested = audioPlaying,
      visible = isAttachedToWindow && windowVisibility == VISIBLE,
      loop = audioLoop,
      channel = audioChannel,
    ) { phase ->
      onAudioState?.invoke(phase.wire)
      // Wake the frame loop when audio starts; it stops again once the level has settled.
      requestFrame()
    }
  }

  private fun applyAudioTargets() {
    if (audioMode == "playback") {
      // Paused, interrupted, ended or failed playback is silence, never the manual level.
      val sample = EffectAudioHub.sample(audioSubscriberId) ?: AudioAnalysisSample.SILENT
      motion.levelTarget = sample.level
      motion.band0Target = sample.low
      motion.band1Target = sample.lowMid
      motion.band2Target = sample.highMid
      motion.band3Target = sample.high
      return
    }
    val lv = manualLevel.coerceIn(0.0, 1.0)
    motion.levelTarget = lv
    if (manualBands.size >= 4) {
      motion.band0Target = manualBands[0].coerceIn(0.0, 1.0)
      motion.band1Target = manualBands[1].coerceIn(0.0, 1.0)
      motion.band2Target = manualBands[2].coerceIn(0.0, 1.0)
      motion.band3Target = manualBands[3].coerceIn(0.0, 1.0)
    } else {
      motion.band0Target = lv
      motion.band1Target = lv
      motion.band2Target = lv
      motion.band3Target = lv
    }
  }

  private fun requestFrame(delayMillis: Long = 0) {
    if (scheduled || !isAttachedToWindow || windowVisibility != VISIBLE) return
    scheduled = true
    if (delayMillis > 0) {
      Choreographer.getInstance().postFrameCallbackDelayed(callback, delayMillis)
    } else {
      Choreographer.getInstance().postFrameCallback(callback)
    }
  }

  private fun stopFrames() {
    if (scheduled) Choreographer.getInstance().removeFrameCallback(callback)
    scheduled = false
    lastFrameNanos = 0L
  }

  private fun step(nanos: Long) {
    if (!isAttachedToWindow || windowVisibility != VISIBLE) return stopFrames()
    if (!isShown || !getGlobalVisibleRect(visibleRect)) {
      // Off screen: the clock stops and frames only poll for the view coming back.
      lastFrameNanos = 0L
      requestFrame(POLL_MILLIS)
      return
    }
    checkPower()
    applyAudioTargets()
    val dt = if (lastFrameNanos == 0L) 1.0 / 60 else ((nanos - lastFrameNanos) / 1e9).coerceIn(0.0, 1.0 / 15)
    lastFrameNanos = nanos
    if (critical) motion.settle()
    val clock = animated && !critical
    if (clock) time += dt * speed
    val moving = !critical && motion.advance(dt)
    // Only real output keeps frames coming: not a wish to play after the end, a failure or a hold.
    val audioActive = !critical && audioMode == "playback" && EffectAudioHub.isPlaying(audioSubscriberId)
    // Audio alone (reduced motion or a paused clock) needs no more than 30 Hz.
    val audioOnly = audioActive && !clock
    updateBlur()
    invalidate()
    if (clock || moving || audioActive) {
      requestFrame(if (throttled || audioOnly) THROTTLED_MILLIS else 0)
    } else {
      lastFrameNanos = 0L
    }
  }

  /** Battery Saver and the thermal status are binder calls, so they are read every two seconds. */
  private fun checkPower() {
    val now = SystemClock.uptimeMillis()
    if (now - lastPowerCheck < POWER_CHECK_MILLIS) return
    lastPowerCheck = now
    val thermal = if (Build.VERSION.SDK_INT >= 29) power?.currentThermalStatus ?: 0 else 0
    critical = Build.VERSION.SDK_INT >= 29 && thermal >= PowerManager.THERMAL_STATUS_CRITICAL
    throttled = power?.isPowerSaveMode == true || (Build.VERSION.SDK_INT >= 29 && thermal >= PowerManager.THERMAL_STATUS_SEVERE)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (Build.VERSION.SDK_INT >= 29 && thermalListener != null) {
      power?.addThermalStatusListener(context.mainExecutor, thermalListener)
    }
    lastPowerCheck = -POWER_CHECK_MILLIS
    syncAudio()
    requestFrame()
  }

  override fun onDetachedFromWindow() {
    if (Build.VERSION.SDK_INT >= 29 && thermalListener != null) {
      power?.removeThermalStatusListener(thermalListener)
    }
    EffectAudioHub.detach(audioSubscriberId)
    stopFrames()
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    syncAudio()
    if (visibility == VISIBLE) requestFrame() else stopFrames()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    if (isVisible) requestFrame()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    requestFrame()
  }

  override fun onViewAdded(child: View) {
    super.onViewAdded(child)
    appliedBlur = -1f
    updateBlur()
  }

  override fun dispatchDraw(canvas: Canvas) {
    val below = effect == "liquidMetal" || effect == "voiceGlow"
    if (below) drawEffect(canvas)
    super.dispatchDraw(canvas)
    if (!below) drawEffect(canvas)
  }

  private fun drawEffect(canvas: Canvas) {
    if (width <= 0 || height <= 0) return
    fillFrame()
    if (Build.VERSION.SDK_INT >= 33 && canvas.isHardwareAccelerated && Agsl.draw(canvas, frame)) return
    fallback.draw(canvas, frame)
  }

  private fun fillFrame() {
    frame.effect = effect
    frame.width = width.toFloat()
    frame.height = height.toFloat()
    frame.scale = density
    frame.time = time % 3600
    frame.strength = strength.coerceIn(0.0, 1.0)
    frame.extent = extent
    frame.radius = (radiusPoints * density).toFloat()
    frame.line = (linePoints * density).toFloat()
    frame.inset = (insetPoints * density).toFloat()
    frame.level = motion.level
    frame.band0 = motion.band0
    frame.band1 = motion.band1
    frame.band2 = motion.band2
    frame.band3 = motion.band3
    frame.stage = motion.easedStage
    frame.count = count
    frame.head = motion.head
    frame.tail = motion.tail
    frame.dark = dark
    frame.rtl = layoutDirection == LAYOUT_DIRECTION_RTL
  }

  /** Generation only: the children blur until the mosaic has dissolved (Android 12+). */
  private fun updateBlur() {
    if (Build.VERSION.SDK_INT < 31) return
    val radius = if (effect == "generation") (BLUR_POINTS * density * (1 - motion.easedStage.coerceIn(0.0, 1.0))).toFloat() else 0f
    if (kotlin.math.abs(radius - appliedBlur) < 0.5f) return
    appliedBlur = radius
    val blur = if (radius >= 0.5f) RenderEffect.createBlurEffect(radius, radius, Shader.TileMode.CLAMP) else null
    for (index in 0 until childCount) getChildAt(index).setRenderEffect(blur)
  }

  private companion object {
    const val POLL_MILLIS = 125L
    const val THROTTLED_MILLIS = 32L
    const val POWER_CHECK_MILLIS = 2_000L
    const val BLUR_POINTS = 14.0
  }
}

/** AGSL drawing on the UI thread, only loaded on Android 13+. */
private object Agsl {
  private val paints = mutableMapOf<String, Paint>()

  fun draw(canvas: Canvas, frame: EffectFrame): Boolean {
    val paint = paints.getOrPut(frame.effect) {
      val source = EffectShaders.source(frame.effect) ?: return false
      Paint().apply {
        shader = try {
          RuntimeShader(source)
        } catch (_: IllegalArgumentException) {
          // A rejected program uses Canvas for every instance of this effect.
          null
        }
      }
    }
    val shader = paint.shader as? RuntimeShader ?: return false
    // Each draw records a native shader snapshot. Replace every uniform before reusing the builder.
    apply(shader, frame)
    canvas.drawRect(0f, 0f, frame.width, frame.height, paint)
    return true
  }

  private fun apply(shader: RuntimeShader, frame: EffectFrame) {
    for (index in 0 until 4) {
      val color = frame.colors[index]
      shader.setFloatUniform(
        "c$index",
        Color.red(color) / 255f, Color.green(color) / 255f, Color.blue(color) / 255f, Color.alpha(color) / 255f,
      )
    }
    shader.setFloatUniform("res", frame.width, frame.height)
    shader.setFloatUniform("time", frame.time.toFloat())
    shader.setFloatUniform("scale", frame.scale)
    shader.setFloatUniform("strength", frame.strength.toFloat())
    shader.setFloatUniform("extent", frame.extent.toFloat())
    shader.setFloatUniform("radius", frame.radius)
    shader.setFloatUniform("line", frame.line)
    shader.setFloatUniform("inset", frame.inset)
    shader.setFloatUniform("level", frame.level.toFloat())
    shader.setFloatUniform("stage", frame.stage.toFloat())
    shader.setFloatUniform("count", frame.count.toFloat())
    shader.setFloatUniform("head", frame.head.toFloat())
    shader.setFloatUniform("tail", frame.tail.toFloat())
    shader.setFloatUniform("dark", if (frame.dark) 1f else 0f)
    shader.setFloatUniform("rtl", if (frame.rtl) 1f else 0f)
    shader.setFloatUniform("bands", frame.band0.toFloat(), frame.band1.toFloat(), frame.band2.toFloat(), frame.band3.toFloat())
  }
}

class HybridNativeEffectView private constructor(
  private val view: EffectGroup,
  override val nativeState: ViewState,
) : HybridNativeEffectViewSpec(), NativeView, ViewOperations by nativeState {
  override var effect: String = ""
  override var colors: DoubleArray = DoubleArray(0)
  override var animated: Boolean = true
  override var stage: Double = 0.0
  override var transition: Double = 0.4
  override var speed: Double = 1.0
  override var strength: Double = 1.0
  override var extent: Double = 0.0
  override var shapeRadius: Double = 0.0
  override var lineWidth: Double = 1.0
  override var inset: Double = 0.0
  override var level: Double = 0.0
  override var bands: DoubleArray = DoubleArray(0)
  override var audioMode: String = "manual"
  override var audioSource: String = ""
  override var audioPlaying: Boolean = false
  override var audioLoop: Boolean = false
  override var audioChannel: String = ""
  override var onAudioState: Callback<(state: String) -> Unit>? = null
    set(value) {
      field = value
      // Phases can change inside a prop update; tell JavaScript after that update returns.
      view.onAudioState = value?.let { callback ->
        { state -> view.post { runCatching { callback.callSync(state) } } }
      }
    }
  override var attack: Double = 0.08
  override var release: Double = 0.3
  override var count: Double = 1.0
  override var index: Double = 0.0
  override var dark: Boolean = false

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    view.effect = effect
    for (slot in 0 until 4) {
      val value = colors.getOrNull(slot) ?: colors.lastOrNull()
      view.frame.colors[slot] = value?.rgbaToArgb() ?: Color.WHITE
    }
    view.animated = animated
    view.speed = speed
    view.strength = strength
    view.extent = extent
    view.radiusPoints = shapeRadius
    view.linePoints = lineWidth
    view.insetPoints = inset
    view.count = count
    view.dark = dark
    view.manualLevel = level.coerceIn(0.0, 1.0)
    view.manualBands = bands
    view.audioMode = audioMode
    view.audioSource = audioSource
    view.audioPlaying = audioPlaying
    view.audioLoop = audioLoop
    view.audioChannel = audioChannel
    view.motion.attack = attack.coerceAtLeast(0.0)
    view.motion.release = release.coerceAtLeast(0.0)
    view.motion.stageTarget = stage
    view.motion.transition = transition.coerceAtLeast(0.0)
    view.motion.indexTarget = index
    view.commit()
  }

  companion object : HybridNativeEffectViewSpec.Companion {
    override fun constructor(): HybridNativeEffectView {
      val view = EffectGroup(AndroidHost.context)
      return HybridNativeEffectView(view, ViewState(view))
    }
  }
}
