package com.margelo.nitro.uikit

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderNode
import android.view.Choreographer
import android.graphics.Shader
import android.os.Build
import android.os.Bundle
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.accessibility.AccessibilityEvent
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.customview.widget.ExploreByTouchHelper
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/** Everything the chart host draws, in the unit square, as JavaScript computed it. */
internal class ChartModel {
  var mark = "line"
  var paths = DoubleArray(0)
  var pathOffsets = DoubleArray(0)
  var areaFill = 0
  var areaOpacity = 0.24
  var baseline = 1.0
  /** Line width in dp. */
  var strokeWidth = 2f
  var seriesDashes = DoubleArray(0)
  var pointX = DoubleArray(0)
  var pointY = DoubleArray(0)
  var markers = DoubleArray(0)
  var endDot = false
  var pulse = false
  var shift = 0.0
  var shiftDuration = 0.0
  var bars = DoubleArray(0)
  var vertical = true
  /** Bar corner radius in dp. */
  var barRadius = 6f
  /** Continuous corners: Android approximates them with a wider circular radius. */
  var squircle = false
  var slots = DoubleArray(0)
  var segments = DoubleArray(0)
  /** Ring width in dp. */
  var ringThickness = 14f
  /** Gap between ring segments in dp. */
  var ringGap = 3f
  var ringSweep = 1.0
  var gridY = DoubleArray(0)
  var gridX = DoubleArray(0)
  var references = DoubleArray(0)
  var bands = DoubleArray(0)
  var seriesColors = IntArray(0)

  val isBar: Boolean get() = mark == "bar"
  val isRing: Boolean get() = mark == "ring"
  val isLine: Boolean get() = !isBar && !isRing
  val seriesCount: Int get() = max(pathOffsets.size - 1, 0)
  val pointCount: Int get() = pointX.size
  val barCount: Int get() = bars.size / ChartGeometry.BAR_FIELDS
  val segmentCount: Int get() = segments.size / 2

  /** Points, categories or segments a finger or TalkBack can select. */
  val selectableCount: Int
    get() = when {
      isBar -> slots.size
      isRing -> segmentCount
      else -> pointCount
    }

  fun pathStart(series: Int): Int = pathOffsets[series].toInt().coerceIn(0, paths.size)

  fun pathEnd(series: Int): Int = max(pathStart(series), pathOffsets[series + 1].toInt().coerceIn(0, paths.size))

  fun color(index: Int): Int {
    val count = seriesColors.size
    if (count == 0) return Color.BLACK
    return seriesColors[((index % count) + count) % count]
  }

  fun y(series: Int, index: Int): Double {
    val at = series * pointCount + index
    return if (index in 0 until pointCount && at >= 0 && at < pointY.size) pointY[at] else Double.NaN
  }

  /** Whether the dashed and shaded guides run along x (vertical bars, lines) or along y. */
  val horizontalGuides: Boolean get() = vertical || !isBar
}

/**
 * The native drawing surface of every chart family, drawn with a Canvas. Motion runs on two
 * reusable animators: one for geometry (entry reveal, morphs, the live slide) and one for selection
 * (crosshair glide, dimming). Every frame interpolates preallocated float arrays and rebuilds
 * rewound paths, so drawing allocates nothing.
 */
internal class ChartCanvasView(context: Context) : View(context) {
  var model = ChartModel()
    private set
  var onSelect: ((index: Int, x: Float, phase: String) -> Unit)? = null

  // Motion, in seconds.
  var animateEntry = true
  var revealDuration = 0.9
  var changeDuration = 0.45
  var stagger = 0.04
  var reducedMotion = false
    set(value) {
      if (field == value) return
      field = value
      if (value) finishAnimations()
      samples.configureLive(samples.settings, value)
      syncPulse()
    }

  // Colors, ARGB.
  var trackColor = DEFAULT_TRACK
  var gridColor = DEFAULT_GRID
  var referenceColor = DEFAULT_REFERENCE
  var bandColor = DEFAULT_TRACK
  var crosshairColor = DEFAULT_REFERENCE
  var haloColor = Color.WHITE

  // Selection.
  var interaction = "none"
  var dimOpacity = 0.35f
    set(value) {
      if (field == value) return
      field = value
      if (drawn != null) select(selected, animated = false, force = true)
    }
  var selected = -1
    private set
  private var requestedSelection = -1
  private var touching = false

  // Samples: data the host keeps in the shared core (`source: "samples"`).
  var source = "geometry"
  val samples = ChartSamples()
  /** A line drawn from samples, not from geometry arrays. */
  private val samplesMode: Boolean get() = source == "samples" && model.isLine
  private var samplePaths = ArrayList<Path>()
  private var sampleAreas = ArrayList<Path>()
  private val tickBuffer = DoubleArray(64)
  private var clockRunning = false
  private var clockLast = 0L
  private val clock = Choreographer.FrameCallback { frameTimeNanos -> tickClock(frameTimeNanos) }

  // A live line: samples scrolled by the chart clock (`sampleInterval` above 0).
  val liveMode: Boolean get() = samplesMode && samples.config.live
  var liveStyle = LiveStyle()
    private set
  /** `liveStyle` without the empty placeholder, once there is data. */
  private val live = LiveOverlay(context.resources.displayMetrics.density)
  /** Pixels right of the head kept for the badge or the arrows, eased toward what they need. */
  private var headInset = -1f
  private var liveHeadX = 1.0
  /** Head x, y in view pixels per series, from the paths of the latest frame (NaN for none). */
  private var liveHeads = FloatArray(0)
  private val headScratch = FloatArray(2)
  private val scrubOut = DoubleArray(3)
  /** Seconds of clock since the last live draw. */
  private var liveDt = 0.0
  private var liveFrameDt = 0.0
  private var liveEmpty = true
  private var probeEndpoints = FloatArray(0)
  /** The finger's x while it scrubs a live line, NaN otherwise; and its point on the line. */
  private var liveScrubX = Float.NaN
  private var liveScrubPointX = Float.NaN
  private var liveScrubPointY = Float.NaN
  private var liveScrubWasOn = false
  private var lastScrubEmit = 0L
  private var scrubPendingPhase: String? = null
  private var scrubPendingTime = 0.0
  private var scrubPendingValue = 0.0
  private var scrubPosted = false
  private val flushScrub = Runnable { flushScrubEmit() }
  /** While a finger scrubs a live line: the time and value under it (series 0), and the phase. */
  var onScrub: ((time: Double, value: Double, phase: String) -> Unit)? = null
  /** Receives where the line ended and the dot and ring were drawn, every live frame (the tip probe). */
  internal var tipSink: TipSink? = null

  // Polish.
  /** Opacity of the line right of the crosshair while scrubbing. */
  var scrubFade = 1f
  /** Points over which the line's left edge fades in. */
  var edgeFade = 0f
  /** Dash length of the grid lines in dp; 0 draws them solid. */
  var gridDash = 0f
    set(value) {
      if (field == value) return
      field = value
      gridEffect = if (value > 0) DashPathEffect(floatArrayOf(value * density, value * density), 0f) else null
    }
  private var gridEffect: DashPathEffect? = null
  private var hidden = BooleanArray(0)
  private var seriesAlpha = FloatArray(0)
  private var seriesAlphaFrom = FloatArray(0)
  private val visibilityAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
    duration = 250
    interpolator = LinearInterpolator()
    addUpdateListener { animation ->
      val t = animation.animatedValue as Float
      for (index in seriesAlpha.indices) {
        val target = if (index < hidden.size && hidden[index]) 0f else 1f
        seriesAlpha[index] = lerp(seriesAlphaFrom[index], target, t)
      }
      seriesDirty = true
      invalidate()
    }
  }
  /** Seconds between scrub `move` events to JavaScript. */
  var selectInterval = 0.0
  private var lastEmit = 0L
  private var pendingIndex = -1
  private var pendingX = 0f
  private var pendingPhase: String? = null
  private val flushEmit = Runnable { flushPending() }

  /**
   * The series are recorded once into a render node (API 29+) and replayed while the crosshair,
   * the pulse or a selection redraws the view; they are rebuilt only when they change.
   */
  private val seriesNode: RenderNode? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) RenderNode("KitChartSeries") else null
  private var seriesDirty = true
  private val maskPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
  private var maskShader: LinearGradient? = null
  private var maskWidth = 0f

  // Accessibility, localized by the app.
  var spokenLabel = ""
  var summary = ""
  var pointLabels: Array<String> = emptyArray()

  private val density: Float get() = resources.displayMetrics.density
  private val helper = ChartAccessibility()

  // Paints and scratch geometry, reused every frame.
  private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private val areaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
  }
  private val referenceDash = DashPathEffect(floatArrayOf(4 * density, 4 * density), 0f)
  private val seriesDash = DashPathEffect(floatArrayOf(5 * density, 4 * density), 0f)
  private val scratchPath = Path()
  private val scratchRect = RectF()
  private val scratchRadii = FloatArray(8)
  private val oval = RectF()
  private var linePaths = ArrayList<Path>()
  private var areaPaths = ArrayList<Path>()
  private var areaShaders = arrayOfNulls<LinearGradient>(0)
  private var shaderColor = IntArray(0)
  private var shaderHeight = IntArray(0)
  private var shaderOpacity = FloatArray(0)

  // What is on screen.
  private var drawn: ChartModel? = null
  private var drawnWidth = 0
  private var drawnHeight = 0
  private var pendingEntry = true
  private var pendingChange = false

  // Geometry transition state. Arrays are reallocated only when a revision changes their size.
  private var kind = NONE
  private var elapsedNow = 0f
  private var lineMs = 0f
  private var lineFrom = FloatArray(0)
  private var lineTo = FloatArray(0)
  private var lineShown = FloatArray(0)
  private var seriesFade = BooleanArray(0)
  private var fadeAlpha = 1f
  private var reveal = 1f
  private var slideFrom = 0f
  private var slideMs = 0f
  private var translation = 0f
  private var hasDot = false
  private var dotFromX = 0f
  private var dotFromY = 0f
  private var dotToX = 0f
  private var dotToY = 0f
  private var dotX = 0f
  private var dotY = 0f
  private var dotMs = 0f
  private var dotAlpha = 1f
  private var barMs = 0f
  private var barFrom = FloatArray(0)
  private var barTo = FloatArray(0)
  private var barShown = FloatArray(0)
  private var barDelay = FloatArray(0)
  private var barSpring = BooleanArray(0)
  private var ringMs = 0f
  private var ringFrom = FloatArray(0)
  private var ringTo = FloatArray(0)
  private var ringShown = FloatArray(0)

  private var transitionLive = false
  private var transitionMs = 0f
  private val transitionAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
    interpolator = LinearInterpolator()
    addUpdateListener {
      if (!transitionLive) return@addUpdateListener
      step(it.animatedFraction * transitionMs)
      invalidate()
    }
    addListener(object : AnimatorListenerAdapter() {
      override fun onAnimationEnd(animation: Animator) {
        if (!transitionLive) return
        transitionLive = false
        step(FINISHED)
        invalidate()
      }
    })
  }

  // Selection display state.
  private var crossIndex = -1
  private var glideFrom = -1
  private var glideT = 1f
  private var crossX = 0f
  private var crossFromX = 0f
  private var crossToX = 0f
  private var crossAlpha = 0f
  private var crossAlphaFrom = 0f
  private var crossAlphaTo = 0f
  private var markAlpha = FloatArray(0)
  private var markAlphaFrom = FloatArray(0)
  private var markAlphaTo = FloatArray(0)
  private var ringLift = FloatArray(0)
  private var ringLiftFrom = FloatArray(0)
  private var ringLiftTo = FloatArray(0)

  private var selectionLive = false
  private val selectionAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
    interpolator = LinearInterpolator()
    duration = SELECTION_MS.toLong()
    addUpdateListener {
      if (!selectionLive) return@addUpdateListener
      stepSelection(it.animatedFraction * SELECTION_MS)
      invalidate()
    }
    addListener(object : AnimatorListenerAdapter() {
      override fun onAnimationEnd(animation: Animator) {
        if (!selectionLive) return
        selectionLive = false
        stepSelection(FINISHED)
        invalidate()
      }
    })
  }

  // The end-dot pulse.
  private var pulseRunning = false
  private var pulsePhase = 0f
  private val pulseAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
    duration = PULSE_MS
    repeatCount = ValueAnimator.INFINITE
    interpolator = PULSE_EASE
    addUpdateListener {
      pulsePhase = it.animatedValue as Float
      invalidate()
    }
  }

  // Touch.
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var tracking = false
  private var moved = false
  private var downX = 0f
  private var downY = 0f
  private val holdStart = Runnable { if (!tracking && !moved) beginTrack(downX, downY) }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    ViewCompat.setAccessibilityDelegate(this, helper)
  }

  // Applying the model

  /** A new revision of the geometry. It draws once the view has a size (and, for the entry, a window). */
  fun apply(next: ChartModel) {
    model = next
    if (drawn != null) pendingChange = true
    renderIfReady()
  }

  fun applySelection(index: Int) {
    requestedSelection = index
    if (touching) return
    select(index, animated = true)
  }

  /** Labels or colors changed without a new revision. */
  fun refresh() {
    helper.invalidateRoot()
    seriesDirty = true
    invalidate()
  }

  // Samples

  fun configureSamples(config: SamplesConfig, handle: Double) {
    if (samples.configure(config, handle) && drawn != null) {
      pendingChange = true
      renderIfReady()
    }
  }

  /** The store replaced (`appended` -1) or appended to a series. */
  fun samplesChanged(series: Int, appended: Int) {
    samples.changed()
    syncPulse()
    if (!liveMode || drawn == null || pendingEntry) {
      if (drawn != null) pendingChange = true
      renderIfReady()
      return
    }
    // A live line moves on its clock; a stopped one (paused, settled) draws this change now.
    syncClock()
    if (!clockRunning) invalidate()
  }

  /** How a live line moves and what it draws around its tip. */
  fun configureLive(settings: LiveSettings, style: LiveStyle) {
    val restyled = style != liveStyle
    val retimed = settings != samples.settings
    liveStyle = style
    samples.configureLive(settings, reducedMotion)
    if (!liveMode || drawn == null) return
    if (retimed) samples.stepLive(ChartCore.now())
    syncClock()
    if ((restyled || retimed) && !clockRunning) invalidate()
  }

  /** The scrub label from JavaScript, shown on the next frame. */
  fun setScrubLabel(text: String) {
    if (live.scrubLabel == text) return
    live.scrubLabel = text
    if (liveMode && !liveScrubPointX.isNaN()) invalidate()
  }

  /** A live line scrolls with the clock while it is on screen; only a paused one that settled stops. */
  private fun clockNeeded(): Boolean {
    if (!liveMode || !attached || !onScreen || drawn == null) return false
    val stopped = samples.settings.paused && !samples.settling && liveScrubX.isNaN()
    val loading = !samples.hasHead && liveStyle.placeholder == "loading" && !reducedMotion
    return !stopped || loading
  }

  private fun syncClock() {
    val needed = clockNeeded()
    if (needed && !clockRunning) {
      clockRunning = true
      clockLast = 0L
      Choreographer.getInstance().postFrameCallback(clock)
    } else if (!needed && clockRunning) {
      clockRunning = false
      Choreographer.getInstance().removeFrameCallback(clock)
    }
  }

  /** One core step per frame at the chart clock's now; the draw builds paths and tip from it. */
  private fun tickClock(frameTimeNanos: Long) {
    if (!clockRunning) return
    val dt = if (clockLast > 0) min((frameTimeNanos - clockLast) / 1e9, 0.1) else 1.0 / 60
    clockLast = frameTimeNanos
    liveDt += dt
    samples.stepLive(ChartCore.now())
    invalidate()
    if (clockNeeded()) Choreographer.getInstance().postFrameCallback(clock) else clockRunning = false
  }

  /** Unit x of a point of a line, from geometry or samples; null when it does not exist. */
  private fun unitPointX(index: Int): Float? {
    if (samplesMode) {
      if (!sampleSelectable(index)) return null
      if (liveMode) return samples.liveUnitX(index.toLong(), liveHeadX).toFloat()
      return samples.view.unitX(index.toLong()).toFloat()
    }
    return if (index in model.pointX.indices) model.pointX[index].toFloat() else null
  }

  /** Unit y of a series at a point, NaN for a gap. */
  private fun unitPointY(current: ChartModel, series: Int, index: Int): Double {
    if (samplesMode) {
      val value = samples.value(series, index.toLong())
      return if (value.isFinite()) samples.view.unitY(value) else Double.NaN
    }
    return current.y(series, index)
  }

  private fun sampleSelectable(index: Int): Boolean =
    !samples.isEmpty && index >= samples.firstIndex && index <= samples.lastIndex

  private val lineSeriesCount: Int get() = if (samplesMode) samples.config.seriesCount else model.seriesCount

  private fun drawSampleLines(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    val count = samples.config.seriesCount
    while (samplePaths.size < count) samplePaths.add(Path())
    while (sampleAreas.size < count) sampleAreas.add(Path())
    val stroke = shown.strokeWidth * density
    canvas.save()
    canvas.clipRect(0f, 0f, w, h)
    if (reveal < 1f) {
      val full = w + stroke * 4
      canvas.clipRect(-stroke * 2, -20 * density, -stroke * 2 + full * reveal, h + 20 * density)
    }
    for (series in 0 until count) {
      val line = samplePaths[series]
      val area = if (shown.areaFill > 0) sampleAreas[series] else null
      samples.buildPaths(series, w, h, line, area, shown.baseline.toFloat())
      val color = shown.color(series)
      val alpha = (if (series < seriesAlpha.size) seriesAlpha[series] else 1f) * fadeAlpha
      if (alpha <= 0f) continue
      if (area != null) {
        if (shown.areaFill == 1) {
          areaPaint.shader = areaShader(series, color, shown.areaOpacity.toFloat())
          areaPaint.color = Color.BLACK
          areaPaint.alpha = (alpha * 255).roundToInt()
        } else {
          areaPaint.shader = null
          areaPaint.color = withAlpha(color, shown.areaOpacity.toFloat() * alpha)
        }
        canvas.drawPath(area, areaPaint)
      }
      linePaint.color = color
      linePaint.alpha = (Color.alpha(color) * alpha).roundToInt()
      linePaint.strokeWidth = stroke
      linePaint.pathEffect = null
      canvas.drawPath(line, linePaint)
    }
    canvas.restore()
  }

  /**
   * One frame of a live line, from the latest core step: each series' path ends at its head, and
   * the overlay later in this `onDraw` puts the dot, ring, arrows and badge at those same heads.
   */
  private fun drawLive(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    val dt = liveDt
    liveDt = 0.0
    liveFrameDt = dt
    val target = live.headInset(liveStyle)
    headInset = if (headInset >= 0f && dt > 0 && !reducedMotion) {
      headInset + (target - headInset) * (1 - 0.8.pow(min(dt, 0.05) * 60)).toFloat()
    } else {
      target
    }
    if (abs(headInset - target) < 0.25f * density) headInset = target
    val headX = (max(w - headInset, w * 0.5f) / w).toDouble()
    liveHeadX = headX
    val count = samples.config.seriesCount
    while (samplePaths.size < count) samplePaths.add(Path())
    while (sampleAreas.size < count) sampleAreas.add(Path())
    if (liveHeads.size != count * 2) liveHeads = FloatArray(count * 2)
    val fills = shown.areaFill > 0
    val probing = tipSink != null
    if (probing && probeEndpoints.size != count * 2) probeEndpoints = FloatArray(count * 2)
    for (series in 0 until count) {
      samples.buildLivePaths(series, headX, w, h, samplePaths[series], if (fills) sampleAreas[series] else null, shown.baseline.toFloat(), headScratch)
      liveHeads[series * 2] = headScratch[0]
      liveHeads[series * 2 + 1] = headScratch[1]
      if (probing) {
        probeEndpoints[series * 2] = samples.pathEndX
        probeEndpoints[series * 2 + 1] = samples.pathEndY
      }
    }
    liveEmpty = !samples.hasHead

    // The finger's point on the line it just built.
    liveScrubPointX = Float.NaN
    liveScrubPointY = Float.NaN
    if (!liveScrubX.isNaN() && !liveEmpty) {
      val unitX = (liveScrubX / w).toDouble()
      for (series in 0 until count) {
        if (hidden.getOrElse(series) { false } || !samples.liveScrub(unitX, headX, series, scrubOut)) continue
        liveScrubPointX = min(liveScrubX, (headX * w).toFloat())
        liveScrubPointY = (scrubOut[2] * h).toFloat()
        emitScrub(scrubOut[0], scrubOut[1], if (liveScrubWasOn) "move" else "begin")
        liveScrubWasOn = true
        break
      }
    }

    // Left edge fade, and right of the scrub dimmed.
    val edge = if (edgeFade > 0f) min(edgeFade * density, w / 2) else 0f
    val crossing = if (liveScrubPointX.isNaN()) -1f else max(liveScrubPointX, edge).coerceIn(0f, w)
    if (edge > 0f) canvas.saveLayer(0f, 0f, w, h, null)
    if (crossing >= 0f) {
      canvas.save()
      canvas.clipRect(0f, 0f, crossing, h)
      drawLiveSeries(canvas, shown, w, h)
      canvas.restore()
      canvas.saveLayerAlpha(crossing, 0f, w, h, (LIVE_SCRUB_DIM * 255).roundToInt())
      drawLiveSeries(canvas, shown, w, h)
      canvas.restore()
    } else {
      drawLiveSeries(canvas, shown, w, h)
    }
    if (edge > 0f) {
      if (maskShader == null || maskWidth != edge) {
        maskShader = LinearGradient(0f, 0f, edge, 0f, Color.TRANSPARENT, Color.BLACK, Shader.TileMode.CLAMP)
        maskWidth = edge
      }
      maskPaint.shader = maskShader
      canvas.drawRect(0f, 0f, edge, h, maskPaint)
      canvas.restore()
    }
  }

  /** The live paths built this frame, clipped to the plot. */
  private fun drawLiveSeries(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    val count = min(samples.config.seriesCount, samplePaths.size)
    val stroke = shown.strokeWidth * density
    val tint = samples.frame[ChartCore.FRAME_TINT].toFloat()
    val dataOpacity = samples.frame[ChartCore.FRAME_DATA_OPACITY].toFloat()
    canvas.save()
    canvas.clipRect(0f, 0f, w, h)
    for (series in 0 until count) {
      val alpha = seriesAlpha.getOrElse(series) { 1f } * dataOpacity
      if (alpha <= 0f) continue
      val base = shown.color(series)
      if (shown.areaFill > 0) {
        if (shown.areaFill == 1) {
          areaPaint.shader = areaShader(series, base, shown.areaOpacity.toFloat())
          areaPaint.color = Color.BLACK
          areaPaint.alpha = (alpha * 255).roundToInt()
        } else {
          areaPaint.shader = null
          areaPaint.color = withAlpha(base, shown.areaOpacity.toFloat() * alpha)
        }
        canvas.drawPath(sampleAreas[series], areaPaint)
      }
      val color = if (series == 0 && liveStyle.tintLine) {
        LiveOverlay.mix(base, if (tint >= 0) liveStyle.positiveColor else liveStyle.negativeColor, abs(tint))
      } else {
        base
      }
      linePaint.color = color
      linePaint.alpha = (Color.alpha(color) * alpha).roundToInt()
      linePaint.strokeWidth = stroke
      val dashed = series < shown.seriesDashes.size && shown.seriesDashes[series] == 1.0
      linePaint.pathEffect = if (dashed) seriesDash else null
      canvas.drawPath(samplePaths[series], linePaint)
    }
    linePaint.pathEffect = null
    canvas.restore()
  }

  /** The tip, the guides and the scrub of a live line, at the heads of the paths just drawn. */
  private fun drawLiveOverlay(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    live.draw(
      canvas,
      samples.frame,
      liveHeads,
      min(samples.config.seriesCount, liveHeads.size / 2),
      shown,
      hidden,
      haloColor,
      w,
      h,
      liveStyle,
      samples,
      ChartCore.now(),
      liveScrubPointX,
      liveScrubPointY,
      crosshairColor,
      reducedMotion,
      liveFrameDt,
      tipSink,
      probeEndpoints,
    )
  }

  /** Sends the scrub to JavaScript after this draw, at most once per `selectInterval` while moving. */
  private fun emitScrub(time: Double, value: Double, phase: String) {
    val now = android.os.SystemClock.uptimeMillis()
    if (phase == "move" && now - lastScrubEmit < (selectInterval * 1000).toLong()) return
    lastScrubEmit = now
    // A begin not yet delivered stays a begin.
    if (scrubPendingPhase != "begin") scrubPendingPhase = phase
    scrubPendingTime = time
    scrubPendingValue = value
    if (!scrubPosted) {
      scrubPosted = true
      post(flushScrub)
    }
  }

  private fun flushScrubEmit() {
    removeCallbacks(flushScrub)
    scrubPosted = false
    val phase = scrubPendingPhase ?: return
    scrubPendingPhase = null
    onScrub?.invoke(scrubPendingTime, scrubPendingValue, phase)
  }

  /** A finger at view x `x` scrubs the live line, or lifted (`ended`). */
  private fun trackLive(x: Float, ended: Boolean) {
    if (ended) {
      liveScrubX = Float.NaN
      if (liveScrubWasOn) {
        liveScrubWasOn = false
        flushScrubEmit()
        onScrub?.invoke(Double.NaN, Double.NaN, "end")
      }
    } else {
      if (liveScrubX.isNaN()) tick()
      liveScrubX = x.coerceIn(0f, width.toFloat())
    }
    syncClock()
    invalidate()
  }

  /** The series, from the render node when it is current; the fades applied on top. */
  private fun drawSeriesLayer(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    val node = seriesNode
    val record: (Canvas) -> Unit = { target ->
      if (samplesMode) {
        samples.updateView((w).toDouble())
        drawSampleLines(target, shown, w, h)
      } else {
        drawLines(target, shown, w, h)
      }
    }
    if (samplesMode) samples.updateView(w.toDouble())
    val crossing = if (scrubFade < 1f && touching && crossAlpha > 0f && crossIndex >= 0) (crossX * w).coerceIn(0f, w) else -1f
    val edge = if (edgeFade > 0f) min(edgeFade * density, w / 2) else 0f
    val layered = edge > 0f
    if (layered) canvas.saveLayer(0f, -h, w, h * 2, null)
    if (node != null && canvas.isHardwareAccelerated && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      if (seriesDirty || node.width != width || node.height != height) {
        node.setPosition(0, 0, width, height)
        node.setClipToBounds(false)
        val target = node.beginRecording()
        record(target)
        node.endRecording()
        seriesDirty = false
      }
      if (crossing >= 0f) {
        canvas.save()
        canvas.clipRect(-w, -h, crossing, h * 2)
        canvas.drawRenderNode(node)
        canvas.restore()
        canvas.saveLayerAlpha(crossing, -h, w * 2, h * 2, (scrubFade * 255).roundToInt())
        canvas.drawRenderNode(node)
        canvas.restore()
      } else {
        canvas.drawRenderNode(node)
      }
    } else {
      if (crossing >= 0f) {
        canvas.save()
        canvas.clipRect(-w, -h, crossing, h * 2)
        record(canvas)
        canvas.restore()
        canvas.saveLayerAlpha(crossing, -h, w * 2, h * 2, (scrubFade * 255).roundToInt())
        record(canvas)
        canvas.restore()
      } else {
        record(canvas)
      }
      seriesDirty = false
    }
    if (layered) {
      if (maskShader == null || maskWidth != edge) {
        maskShader = LinearGradient(0f, 0f, edge, 0f, Color.TRANSPARENT, Color.BLACK, Shader.TileMode.CLAMP)
        maskWidth = edge
      }
      maskPaint.shader = maskShader
      canvas.drawRect(0f, -h, edge, h * 2, maskPaint)
      canvas.restore()
    }
  }

  /** Hides or shows series with a short fade; geometry and the domain come from JavaScript. */
  fun setSeriesHidden(flags: BooleanArray) {
    if (flags.contentEquals(hidden)) return
    hidden = flags
    val count = max(flags.size, lineSeriesCount)
    if (seriesAlpha.size < count) {
      seriesAlpha = FloatArray(count) { if (it < seriesAlpha.size) seriesAlpha[it] else 1f }
    }
    seriesAlphaFrom = seriesAlpha.copyOf()
    visibilityAnimator.cancel()
    if (reducedMotion || !isAttachedToWindow) {
      for (index in seriesAlpha.indices) seriesAlpha[index] = if (index < flags.size && flags[index]) 0f else 1f
      seriesDirty = true
      invalidate()
    } else {
      visibilityAnimator.start()
    }
  }

  // Applying the model

  private fun renderIfReady() {
    if (width <= 0 || height <= 0) return
    val resized = width != drawnWidth || height != drawnHeight
    if (pendingEntry) {
      // Wait for a window so the reveal plays where someone can see it.
      if (!isAttachedToWindow) return
      pendingEntry = false
      pendingChange = false
      render(if (animateEntry && !reducedMotion) ENTRY else NONE)
    } else if (pendingChange) {
      pendingChange = false
      render(if (reducedMotion || resized || !isAttachedToWindow) NONE else CHANGE)
    } else if (resized && drawn != null) {
      render(NONE)
    }
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    renderIfReady()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    attached = true
    onScreen = isShown
    if (pendingEntry) renderIfReady()
    syncPulse()
    syncClock()
  }

  override fun onDetachedFromWindow() {
    // Stop every clock now: `isAttachedToWindow` stays true until super returns.
    attached = false
    onScreen = false
    pulseAnimator.cancel()
    pulseRunning = false
    if (clockRunning) {
      clockRunning = false
      Choreographer.getInstance().removeFrameCallback(clock)
    }
    removeCallbacks(flushEmit)
    removeCallbacks(holdStart)
    removeCallbacks(flushScrub)
    scrubPosted = false
    scrubPendingPhase = null
    liveScrubX = Float.NaN
    liveScrubWasOn = false
    if (tracking) {
      tracking = false
      touching = false
    }
    finishAnimations()
    syncPulse()
    syncClock()
    super.onDetachedFromWindow()
  }

  private fun render(transition: Int) {
    val previous = drawn
    val next = model
    drawn = next
    drawnWidth = width
    drawnHeight = height
    // The arrays already hold what is on screen; stop the animator without snapping it.
    val slideLeft = if (transitionLive) max(0f, slideMs - elapsedNow) else 0f
    stopTransition()
    kind = if (liveMode) NONE else transition
    elapsedNow = 0f
    when {
      next.isBar -> {
        clearLines()
        clearRing()
        prepareBars(next, previous)
      }
      next.isRing -> {
        clearLines()
        clearBars()
        prepareRing(next, previous)
      }
      else -> {
        clearBars()
        clearRing()
        if (source == "samples") {
          clearLines()
          if (samples.config.live) samples.stepLive(ChartCore.now())
          lineMs = ((if (kind == ENTRY) revealDuration else changeDuration) * 1000).toFloat()
          seriesFade = BooleanArray(samples.config.seriesCount) { kind == CHANGE && !samples.config.live }
          hasDot = false
          val count = samples.config.seriesCount
          if (areaShaders.size != count) {
            areaShaders = arrayOfNulls(count)
            shaderColor = IntArray(count)
            shaderHeight = IntArray(count)
            shaderOpacity = FloatArray(count)
          }
        } else {
          prepareLines(next, previous, slideLeft)
        }
      }
    }
    seriesDirty = true
    val total = totalMs()
    step(0f)
    if (kind != NONE && total > 0f) {
      transitionMs = total
      transitionLive = true
      transitionAnimator.duration = total.toLong().coerceAtLeast(1)
      transitionAnimator.start()
    } else {
      kind = NONE
      step(FINISHED)
    }
    syncPulse()
    syncClock()
    select(if (touching) selected else requestedSelection, animated = false, force = true)
    helper.invalidateRoot()
    drawPending = true
    invalidate()
  }

  private fun totalMs(): Float {
    var total = max(lineMs + if (kind == ENTRY) DOT_APPEAR_MS else 0f, max(dotMs, slideMs))
    total = max(total, ringMs)
    val springMs = (ChartGeometry.springSettleSeconds * 1000).toFloat()
    for (index in barDelay.indices) {
      val duration = if (barSpring[index]) max(barMs, springMs) else barMs
      total = max(total, barDelay[index] + duration)
    }
    return total
  }

  private fun stopTransition() {
    transitionLive = false
    transitionAnimator.cancel()
  }

  /** Lands every running animation on its target, like a detached gauge. */
  private fun finishAnimations() {
    if (transitionLive) {
      stopTransition()
      step(FINISHED)
    }
    if (selectionLive) {
      selectionLive = false
      selectionAnimator.cancel()
      stepSelection(FINISHED)
    }
    invalidate()
  }

  /** The geometry `elapsed` milliseconds into the current transition. */
  private fun step(elapsed: Float) {
    elapsedNow = elapsed
    seriesDirty = true
    // Lines.
    if (kind == ENTRY) {
      reveal = REVEAL_EASE.getInterpolation(progress(elapsed, lineMs))
      dotAlpha = progress(elapsed - lineMs * 0.85f, DOT_APPEAR_MS)
    } else {
      reveal = 1f
      dotAlpha = 1f
    }
    val morph = if (kind == CHANGE) CHANGE_EASE.getInterpolation(progress(elapsed, lineMs)) else 1f
    for (index in lineShown.indices) lineShown[index] = lerp(lineFrom[index], lineTo[index], morph)
    fadeAlpha = if (kind == CHANGE) progress(elapsed, lineMs) else 1f
    translation = slideFrom * (1f - progress(elapsed, slideMs))
    val dot = CHANGE_EASE.getInterpolation(progress(elapsed, dotMs))
    dotX = lerp(dotFromX, dotToX, dot)
    dotY = lerp(dotFromY, dotToY, dot)
    // Bars.
    for (bar in barDelay.indices) {
      val local = elapsed - barDelay[bar]
      val t = when {
        elapsed >= FINISHED -> 1f
        barSpring[bar] -> ChartGeometry.spring(local / 1000.0)
        else -> CHANGE_EASE.getInterpolation(progress(local, barMs))
      }
      val base = bar * 4
      for (field in 0 until 4) barShown[base + field] = lerp(barFrom[base + field], barTo[base + field], t)
    }
    // Ring.
    val sweep = REVEAL_EASE.getInterpolation(progress(elapsed, ringMs))
    for (index in ringShown.indices) ringShown[index] = lerp(ringFrom[index], ringTo[index], sweep)
  }

  // Lines

  private fun clearLines() {
    lineFrom = EMPTY_FLOATS
    lineTo = EMPTY_FLOATS
    lineShown = EMPTY_FLOATS
    seriesFade = BooleanArray(0)
    lineMs = 0f
    slideFrom = 0f
    slideMs = 0f
    dotMs = 0f
    hasDot = false
  }

  private fun prepareLines(next: ChartModel, previous: ChartModel?, slideLeft: Float) {
    val size = next.paths.size
    val seriesCount = next.seriesCount
    val sliding = kind == CHANGE && next.shift > 0 && next.shiftDuration > 0 && next.pointX.size > 1
    val from = if (lineFrom.size == size && lineFrom !== lineShown) lineFrom else FloatArray(size)
    val to = if (lineTo.size == size) lineTo else FloatArray(size)
    val fades = if (seriesFade.size == seriesCount) seriesFade else BooleanArray(seriesCount)
    val old = lineShown
    val canMorph = kind == CHANGE && !sliding && previous != null && previous.isLine
    for (series in 0 until seriesCount) {
      val start = next.pathStart(series)
      val end = next.pathEnd(series)
      for (index in start until end) to[index] = next.paths[index].toFloat()
      var morphs = false
      if (canMorph && previous != null && series < previous.seriesCount) {
        val oldStart = previous.pathStart(series)
        val oldEnd = previous.pathEnd(series)
        if (oldEnd <= old.size && ChartGeometry.compatible(previous.paths, oldStart, oldEnd, next.paths, start, end)) {
          old.copyInto(from, start, oldStart, oldEnd)
          morphs = true
        }
      }
      if (!morphs) {
        for (index in start until end) from[index] = to[index]
      }
      // A different number of points cannot morph; let the new line fade in instead.
      fades[series] = !morphs && kind == CHANGE && !sliding
    }
    lineFrom = from
    lineTo = to
    if (lineShown.size != size) lineShown = FloatArray(size)
    seriesFade = fades
    lineMs = ((if (kind == ENTRY) revealDuration else changeDuration) * 1000).toFloat()
    while (linePaths.size < seriesCount) linePaths.add(Path())
    while (areaPaths.size < seriesCount) areaPaths.add(Path())
    if (areaShaders.size != seriesCount) {
      areaShaders = arrayOfNulls(seriesCount)
      shaderColor = IntArray(seriesCount)
      shaderHeight = IntArray(seriesCount)
      shaderOpacity = FloatArray(seriesCount)
    }

    // The live slide: the new path lands shifted right by the appended slots and glides back.
    if (sliding) {
      val slot = ((next.pointX[1] - next.pointX[0]) * width).toFloat()
      slideFrom = (next.shift * slot).toFloat() + translation
      slideMs = (next.shiftDuration * 1000).toFloat()
    } else if (kind == CHANGE && translation != 0f && slideLeft > 0f) {
      // A morph arrived mid-slide: finish the slide that is under way.
      slideFrom = translation
      slideMs = slideLeft
    } else {
      slideFrom = 0f
      slideMs = 0f
    }

    // The end dot on the last finite point of the first series.
    val hadDot = hasDot && previous != null && previous.isLine
    hasDot = false
    if (next.endDot) {
      for (index in next.pointCount - 1 downTo 0) {
        val y = next.y(0, index)
        if (y.isFinite()) {
          hasDot = true
          dotToX = next.pointX[index].toFloat()
          dotToY = y.toFloat()
          break
        }
      }
    }
    if (hasDot && hadDot && kind == CHANGE) {
      dotFromX = dotX
      dotFromY = dotY
      // Sliding, the dot keeps to the right edge and only eases vertically.
      if (sliding) dotFromX = dotToX
      dotMs = if (sliding) slideMs else changeDuration.toFloat() * 1000
    } else {
      dotFromX = dotToX
      dotFromY = dotToY
      dotMs = 0f
    }
  }

  // Bars

  private fun clearBars() {
    barFrom = EMPTY_FLOATS
    barTo = EMPTY_FLOATS
    barShown = EMPTY_FLOATS
    barDelay = EMPTY_FLOATS
    barSpring = BooleanArray(0)
    barMs = 0f
  }

  private fun prepareBars(next: ChartModel, previous: ChartModel?) {
    val count = next.barCount
    val oldCount = if (previous != null && previous.isBar) min(previous.barCount, barShown.size / 4) else 0
    val from = FloatArray(count * 4)
    val to = FloatArray(count * 4)
    val delays = FloatArray(count)
    val springs = BooleanArray(count)
    val categories = max(next.slots.size, 1)
    // Bars enter one category after another; the whole wave stays under about a third of a second.
    val step = if (categories > 1) min(stagger, 0.32 / (categories - 1)) else 0.0
    for (bar in 0 until count) {
      val record = bar * ChartGeometry.BAR_FIELDS
      val base = bar * 4
      for (field in 0 until 4) to[base + field] = next.bars[record + field].toFloat()
      val collapse = {
        from[base] = to[base]
        from[base + 1] = to[base + 1]
        from[base + 2] = to[base + 2]
        from[base + 3] = to[base + 2]
      }
      when (kind) {
        ENTRY -> {
          collapse()
          delays[bar] = (next.bars[record + 5] * step * 1000).toFloat()
          springs[bar] = true
        }
        CHANGE -> if (bar < oldCount) {
          barShown.copyInto(from, base, base, base + 4)
        } else {
          collapse()
          springs[bar] = true
        }
        else -> to.copyInto(from, base, base, base + 4)
      }
    }
    barFrom = from
    barTo = to
    barShown = FloatArray(count * 4)
    barDelay = delays
    barSpring = springs
    barMs = ((if (kind == ENTRY) revealDuration * 0.7 else changeDuration) * 1000).toFloat()
  }

  // Ring

  private fun clearRing() {
    ringFrom = EMPTY_FLOATS
    ringTo = EMPTY_FLOATS
    ringShown = EMPTY_FLOATS
    ringMs = 0f
  }

  private fun ringThicknessPx(model: ChartModel): Float = model.ringThickness * density

  private fun ringRadius(model: ChartModel): Float =
    max(0f, (min(width, height) - ringThicknessPx(model)) / 2f - 4 * density)

  private fun ringCenterX(): Float = width / 2f

  private fun ringCenterY(model: ChartModel): Float =
    // A half ring sits on the bottom edge so it fills a wide, short view.
    if (model.ringSweep <= 0.5) height - ringThicknessPx(model) / 2f - 4 * density else height / 2f

  private fun prepareRing(next: ChartModel, previous: ChartModel?) {
    val count = next.segmentCount
    val oldCount = if (previous != null && previous.isRing) min(previous.segmentCount, ringShown.size / 2) else 0
    val to = FloatArray(count * 2)
    // Segment ends pulled in so round caps and gaps do not overlap their neighbours.
    val circumference = (2 * Math.PI * ringRadius(next) * ChartGeometry.ringTurn(next.ringSweep)).toFloat()
    var visible = 0
    for (segment in 0 until count) {
      if (next.segments[segment * 2 + 1] > next.segments[segment * 2]) visible++
    }
    val inset = if (visible > 1 && circumference > 0f) (next.ringGap * density / 2f + ringThicknessPx(next) / 2f) / circumference else -1f
    for (segment in 0 until count) {
      val start = next.segments[segment * 2].toFloat()
      val end = next.segments[segment * 2 + 1].toFloat()
      if (inset < 0f) {
        to[segment * 2] = start
        to[segment * 2 + 1] = end
      } else if (end <= start) {
        to[segment * 2] = start
        to[segment * 2 + 1] = start
      } else {
        val middle = (start + end) / 2f
        val a = min(start + inset, middle)
        val b = max(end - inset, middle)
        to[segment * 2] = a
        to[segment * 2 + 1] = max(b, a + 0.0005f)
      }
    }
    val from = FloatArray(count * 2)
    when (kind) {
      // Entry: every segment fans out from the top.
      ENTRY -> Unit
      CHANGE -> ringShown.copyInto(from, 0, 0, min(oldCount, count) * 2)
      else -> to.copyInto(from)
    }
    ringFrom = from
    ringTo = to
    ringShown = FloatArray(count * 2)
    ringMs = ((if (kind == ENTRY) revealDuration else changeDuration) * 1000).toFloat()
  }

  // The end-dot pulse

  /**
   * Attached and visible to the person: the only time the pulse and the live clock run. Tracked
   * here because `isAttachedToWindow` is still true inside `onDetachedFromWindow`.
   */
  private var onScreen = false
  private var attached = false

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    onScreen = isVisible && attached
    syncPulse()
    syncClock()
  }

  private fun syncPulse() {
    val shown = drawn
    val dot = if (samplesMode) shown?.endDot == true && !samples.isEmpty else hasDot
    val running = shown != null && shown.isLine && shown.pulse && shown.endDot && dot && !reducedMotion && attached && onScreen && !liveMode
    pulseRunning = running
    if (running && !pulseAnimator.isStarted) pulseAnimator.start()
    if (!running && pulseAnimator.isStarted) pulseAnimator.cancel()
  }

  // Selection

  private fun select(index: Int, animated: Boolean, force: Boolean = false) {
    val current = model
    val next = if (if (samplesMode) sampleSelectable(index) else index in 0 until current.selectableCount) index else -1
    if (!force && next == selected) return
    val changed = next != selected
    val previous = selected
    selected = next
    val animate = animated && changed && !reducedMotion && isAttachedToWindow
    selectionLive = false
    selectionAnimator.cancel()

    // Dimming of bars and ring segments.
    val marks = if (current.isBar) current.slots.size else if (current.isRing) current.segmentCount else 0
    if (markAlpha.size != marks) {
      markAlpha = FloatArray(marks) { 1f }
      markAlphaFrom = FloatArray(marks)
      markAlphaTo = FloatArray(marks)
      ringLift = FloatArray(marks)
      ringLiftFrom = FloatArray(marks)
      ringLiftTo = FloatArray(marks)
    }
    for (mark in 0 until marks) {
      markAlphaFrom[mark] = markAlpha[mark]
      markAlphaTo[mark] = if (next < 0 || mark == next) 1f else dimOpacity
      ringLiftFrom[mark] = ringLift[mark]
      ringLiftTo[mark] = if (current.isRing && mark == next) 1f else 0f
    }

    // The crosshair of a line chart.
    if (current.isLine && next >= 0) {
      if (samplesMode) samples.updateView(width.toDouble())
      crossToX = unitPointX(next) ?: 0f
      // A short glide between points the controller or TalkBack picks; under a finger the
      // crosshair stays on the point, a glide would trail it.
      if (animate && crossAlpha > 0f && crossIndex >= 0 && !touching) {
        crossFromX = crossX
        glideFrom = crossIndex
      } else {
        crossFromX = crossToX
        glideFrom = next
      }
      crossIndex = next
      crossAlphaFrom = 1f
      crossAlphaTo = 1f
    } else {
      crossAlphaFrom = crossAlpha
      crossAlphaTo = 0f
      crossFromX = crossX
      crossToX = crossX
      glideFrom = crossIndex
    }
    if (previous != next) helper.invalidateRoot()

    stepSelection(0f)
    if (animate) {
      selectionLive = true
      selectionAnimator.start()
    } else {
      stepSelection(FINISHED)
    }
    invalidate()
  }

  private fun stepSelection(elapsed: Float) {
    val glide = CHANGE_EASE.getInterpolation(progress(elapsed, GLIDE_MS))
    crossX = lerp(crossFromX, crossToX, glide)
    glideT = glide
    val fade = progress(elapsed, FADE_MS)
    crossAlpha = lerp(crossAlphaFrom, crossAlphaTo, fade)
    for (mark in markAlpha.indices) markAlpha[mark] = lerp(markAlphaFrom[mark], markAlphaTo[mark], fade)
    val lift = CHANGE_EASE.getInterpolation(progress(elapsed, SELECTION_MS))
    for (mark in ringLift.indices) ringLift[mark] = lerp(ringLiftFrom[mark], ringLiftTo[mark], lift)
  }

  // Drawing

  /** When the first frame with the latest geometry finished drawing, in uptime nanoseconds. */
  internal var lastDrawAt = 0L
    private set
  /** How long the latest `onDraw` took, in nanoseconds. */
  internal var lastDrawNanos = 0L
    private set
  private var drawPending = false

  override fun onDraw(canvas: Canvas) {
    val started = android.os.SystemClock.uptimeNanos()
    drawFrame(canvas)
    val finished = android.os.SystemClock.uptimeNanos()
    lastDrawNanos = finished - started
    if (drawPending && drawn != null) {
      drawPending = false
      lastDrawAt = finished
    }
  }

  /** The scrub path of a finger at `x`, for the benchmarks: `begin`, `move` or `end`. */
  internal fun benchmarkTrack(x: Float, phase: String) {
    if (liveMode) {
      tracking = phase != "end"
      touching = tracking
      trackLive(x, phase == "end")
      return
    }
    val y = height / 2f
    when (phase) {
      "begin" -> {
        tracking = true
        touching = true
        move(indexAt(x, y), "begin")
      }
      "end" -> if (tracking) endTrack()
      else -> move(indexAt(x, y), "move")
    }
  }

  private fun drawFrame(canvas: Canvas) {
    val shown = drawn ?: return
    if (width <= 0 || height <= 0) return
    val w = width.toFloat()
    val h = height.toFloat()
    drawBandsAndGrid(canvas, shown, w, h)
    when {
      shown.isBar -> drawBars(canvas, shown, w, h)
      shown.isRing -> drawRing(canvas, shown)
      liveMode -> drawLive(canvas, shown, w, h)
      else -> drawSeriesLayer(canvas, shown, w, h)
    }
    drawReferences(canvas, shown, w, h)
    if (liveMode) {
      drawLiveOverlay(canvas, shown, w, h)
    } else if (shown.isLine) {
      drawCrosshair(canvas, shown, w, h)
      if (samplesMode) drawSampleEndDot(canvas, shown, w, h) else drawEndDot(canvas, shown, w, h)
      drawSelectionDots(canvas, shown, w, h)
    }
  }

  private fun drawBandsAndGrid(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    fillPaint.shader = null
    fillPaint.color = bandColor
    var index = 0
    while (index + 1 < shown.bands.size) {
      val a = shown.bands[index].toFloat()
      val b = shown.bands[index + 1].toFloat()
      if (shown.horizontalGuides) {
        canvas.drawRect(0f, min(a, b) * h, w, max(a, b) * h, fillPaint)
      } else {
        canvas.drawRect(min(a, b) * w, 0f, max(a, b) * w, h, fillPaint)
      }
      index += 2
    }
    strokePaint.pathEffect = gridEffect
    strokePaint.color = gridColor
    strokePaint.strokeWidth = 1f
    if (liveMode && samples.config.gridTicks > 0) {
      if (!samples.hasHead) return
      strokePaint.alpha = (Color.alpha(gridColor) * samples.frame[ChartCore.FRAME_DATA_OPACITY]).roundToInt()
      // Ticks of the domain the line eases toward, placed in the shown one, so they glide.
      val count = samples.liveTicks(tickBuffer)
      for (index in 0 until count) {
        val y = SampleView.unitY(tickBuffer[index], samples.shownMin, samples.shownMax)
        if (y < -0.001 || y > 1.001) continue
        val at = (y * h).roundToInt() + 0.5f
        canvas.drawLine(0f, at, w, at, strokePaint)
      }
    } else if (samplesMode && samples.config.gridTicks > 0) {
      samples.updateView(w.toDouble())
      val count = samples.ticks(tickBuffer)
      for (index in 0 until count) {
        val y = samples.view.unitY(tickBuffer[index])
        if (y < -0.001 || y > 1.001) continue
        val at = (y * h).roundToInt() + 0.5f
        canvas.drawLine(0f, at, w, at, strokePaint)
      }
    } else {
      for (y in shown.gridY) {
        val at = (y * h).roundToInt() + 0.5f
        canvas.drawLine(0f, at, w, at, strokePaint)
      }
    }
    for (x in shown.gridX) {
      val at = (x * w).toFloat()
      canvas.drawLine(at, 0f, at, h, strokePaint)
    }
    strokePaint.pathEffect = null
  }

  private fun drawReferences(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    if (shown.references.isEmpty()) return
    strokePaint.pathEffect = referenceDash
    strokePaint.color = referenceColor
    strokePaint.strokeWidth = density
    for (value in shown.references) {
      if (shown.horizontalGuides) {
        val at = (value * h).toFloat()
        canvas.drawLine(0f, at, w, at, strokePaint)
      } else {
        val at = (value * w).toFloat()
        canvas.drawLine(at, 0f, at, h, strokePaint)
      }
    }
    strokePaint.pathEffect = null
  }

  private fun drawLines(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    val stroke = shown.strokeWidth * density
    canvas.save()
    // A live chart clips to its plot so the slide brings new values in from the edge.
    if (shown.shiftDuration > 0) canvas.clipRect(0f, 0f, w, h)
    if (reveal < 1f) {
      // Wider and taller than the plot so round caps and the stroke at the edges are not cut.
      val full = w + stroke * 4
      canvas.clipRect(-stroke * 2, -20 * density, -stroke * 2 + full * reveal, h + 20 * density)
    }
    canvas.translate(translation, 0f)
    val count = min(shown.seriesCount, min(linePaths.size, seriesFade.size))
    for (series in 0 until count) {
      val start = shown.pathStart(series)
      val end = min(shown.pathEnd(series), lineShown.size)
      val color = shown.color(series)
      val alpha = (if (seriesFade[series]) fadeAlpha else 1f) * (if (series < seriesAlpha.size) seriesAlpha[series] else 1f)
      if (shown.areaFill > 0) {
        val area = areaPaths[series]
        ChartGeometry.areaPath(area, lineShown, start, end, (shown.baseline * h).toFloat(), w, h)
        if (shown.areaFill == 1) {
          areaPaint.shader = areaShader(series, color, shown.areaOpacity.toFloat())
          areaPaint.color = Color.BLACK
          areaPaint.alpha = (alpha * 255).roundToInt()
        } else {
          areaPaint.shader = null
          areaPaint.color = withAlpha(color, shown.areaOpacity.toFloat() * alpha)
        }
        canvas.drawPath(area, areaPaint)
      }
      val line = linePaths[series]
      ChartGeometry.linePath(line, lineShown, start, end, w, h)
      linePaint.color = color
      linePaint.alpha = (Color.alpha(color) * alpha).roundToInt()
      linePaint.strokeWidth = stroke
      val dashed = series < shown.seriesDashes.size && shown.seriesDashes[series] == 1.0
      linePaint.pathEffect = if (dashed) seriesDash else null
      canvas.drawPath(line, linePaint)
    }
    drawMarkers(canvas, shown, w, h)
    canvas.restore()
  }

  /** The area gradient of one series, rebuilt only when its color, opacity or height changes. */
  private fun areaShader(series: Int, color: Int, opacity: Float): LinearGradient {
    val cached = areaShaders[series]
    if (cached != null && shaderColor[series] == color && shaderHeight[series] == height && shaderOpacity[series] == opacity) {
      return cached
    }
    val built = LinearGradient(0f, 0f, 0f, height.toFloat(), withAlpha(color, opacity), withAlpha(color, 0f), Shader.TileMode.CLAMP)
    areaShaders[series] = built
    shaderColor[series] = color
    shaderHeight[series] = height
    shaderOpacity[series] = opacity
    return built
  }

  private fun drawMarkers(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    var index = 0
    while (index + 1 < shown.markers.size) {
      val series = shown.markers[index].toInt()
      val point = shown.markers[index + 1].toInt()
      index += 2
      val y = shown.y(series, point)
      if (point !in 0 until shown.pointCount || !y.isFinite()) continue
      drawDot(canvas, (shown.pointX[point] * w).toFloat(), (y * h).toFloat(), 4.5f * density, shown.color(series), 2f * density, 1f)
    }
  }

  private fun drawDot(canvas: Canvas, x: Float, y: Float, radius: Float, color: Int, halo: Float, alpha: Float) {
    fillPaint.shader = null
    fillPaint.color = color
    fillPaint.alpha = (Color.alpha(color) * alpha).roundToInt()
    canvas.drawCircle(x, y, radius, fillPaint)
    strokePaint.pathEffect = null
    strokePaint.color = haloColor
    strokePaint.alpha = (Color.alpha(haloColor) * alpha).roundToInt()
    strokePaint.strokeWidth = halo
    canvas.drawCircle(x, y, radius, strokePaint)
  }

  private fun drawEndDot(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    if (!hasDot || dotAlpha <= 0f) return
    val x = dotX * w
    val y = dotY * h
    val color = shown.color(0)
    if (pulseRunning) {
      fillPaint.shader = null
      fillPaint.color = withAlpha(color, 0.35f * 0.9f * (1f - pulsePhase) * dotAlpha)
      canvas.drawCircle(x, y, 4f * density * (1f + 2.2f * pulsePhase), fillPaint)
    }
    drawDot(canvas, x, y, 4f * density, color, 2f * density, dotAlpha)
  }

  private fun drawSampleEndDot(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    if (!shown.endDot) return
    val last = samples.lastIndex
    if (last < 0) return
    val value = samples.value(0, last)
    if (!value.isFinite()) return
    // While a new sample slides in, the dot waits at the right edge.
    val x = min(samples.view.unitX(last).toFloat(), 1f) * w
    val y = samples.view.unitY(value).toFloat() * h
    val color = shown.color(0)
    if (pulseRunning) {
      fillPaint.shader = null
      fillPaint.color = withAlpha(color, 0.35f * 0.9f * (1f - pulsePhase))
      canvas.drawCircle(x, y, 4f * density * (1f + 2.2f * pulsePhase), fillPaint)
    }
    drawDot(canvas, x, y, 4f * density, color, 2f * density, 1f)
  }

  private var crossShader: LinearGradient? = null
  private var crossShaderColor = 0
  private var crossShaderHeight = 0f

  private fun crossValid(shown: ChartModel): Boolean =
    if (samplesMode) sampleSelectable(crossIndex) else crossIndex in 0 until shown.pointCount

  private fun drawCrosshair(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    if (crossAlpha <= 0f || !crossValid(shown)) return
    val x = crossX * w
    strokePaint.pathEffect = null
    // Fades out toward the top and bottom edges.
    if (crossShader == null || crossShaderColor != crosshairColor || crossShaderHeight != h) {
      val clear = crosshairColor and 0x00FFFFFF
      crossShader = LinearGradient(
        0f, 0f, 0f, h,
        intArrayOf(clear, crosshairColor, crosshairColor, clear),
        floatArrayOf(0f, 0.12f, 0.88f, 1f),
        Shader.TileMode.CLAMP,
      )
      crossShaderColor = crosshairColor
      crossShaderHeight = h
    }
    strokePaint.shader = crossShader
    strokePaint.color = Color.BLACK
    strokePaint.alpha = (255 * crossAlpha).roundToInt()
    strokePaint.strokeWidth = density
    canvas.drawLine(x, 0f, x, h, strokePaint)
    strokePaint.shader = null
  }

  private fun drawSelectionDots(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    if (crossAlpha <= 0f || !crossValid(shown)) return
    val x = crossX * w
    for (series in 0 until lineSeriesCount) {
      if (series < hidden.size && hidden[series]) continue
      val target = unitPointY(shown, series, crossIndex)
      if (!target.isFinite()) continue
      val origin = if (glideFrom == crossIndex || samplesMode) Double.NaN else shown.y(series, glideFrom)
      val y = if (origin.isFinite()) lerp(origin.toFloat(), target.toFloat(), glideT) else target.toFloat()
      // A soft glow of the series color around the ring.
      fillPaint.shader = null
      fillPaint.color = withAlpha(shown.color(series), 0.22f * crossAlpha)
      canvas.drawCircle(x, y * h, 11f * density, fillPaint)
      drawDot(canvas, x, y * h, 5f * density, shown.color(series), 2.5f * density, crossAlpha)
    }
  }

  private fun drawBars(canvas: Canvas, shown: ChartModel, w: Float, h: Float) {
    val crossLength = if (shown.vertical) w else h
    val valueLength = if (shown.vertical) h else w
    val radius = shown.barRadius * density * (if (shown.squircle) 1.3f else 1f)
    fillPaint.shader = null
    val count = min(shown.barCount, barShown.size / 4)
    for (bar in 0 until count) {
      val record = bar * ChartGeometry.BAR_FIELDS
      val base = bar * 4
      ChartGeometry.barPath(
        scratchPath, scratchRect, scratchRadii,
        barShown[base] * crossLength, barShown[base + 1] * crossLength,
        barShown[base + 2] * valueLength, barShown[base + 3] * valueLength,
        radius, shown.bars[record + 6].toInt(), shown.vertical,
      )
      val color = shown.color(shown.bars[record + 4].toInt())
      val category = shown.bars[record + 5].toInt()
      val dim = if (category in markAlpha.indices) markAlpha[category] else 1f
      fillPaint.color = color
      fillPaint.alpha = (Color.alpha(color) * dim).roundToInt()
      canvas.drawPath(scratchPath, fillPaint)
    }
  }

  private fun drawRing(canvas: Canvas, shown: ChartModel) {
    val radius = ringRadius(shown)
    val thickness = ringThicknessPx(shown)
    val cx = ringCenterX()
    val cy = ringCenterY(shown)
    oval.set(cx - radius, cy - radius, cx + radius, cy + radius)
    val start = ChartGeometry.ringStartDegrees(shown.ringSweep)
    val total = (360.0 * ChartGeometry.ringTurn(shown.ringSweep)).toFloat()
    ringPaint.color = trackColor
    ringPaint.strokeWidth = thickness
    canvas.drawArc(oval, start, total, false, ringPaint)
    val count = ringShown.size / 2
    for (segment in 0 until count) {
      val from = ringShown[segment * 2]
      val to = ringShown[segment * 2 + 1]
      if (to <= from) continue
      val color = shown.color(segment)
      val dim = if (segment in markAlpha.indices) markAlpha[segment] else 1f
      val lift = if (segment in ringLift.indices) ringLift[segment] else 0f
      ringPaint.color = color
      ringPaint.alpha = (Color.alpha(color) * dim).roundToInt()
      ringPaint.strokeWidth = thickness + lift * 6f * density
      canvas.drawArc(oval, start + from * total, (to - from) * total, false, ringPaint)
    }
  }

  // Touch

  override fun onTouchEvent(event: MotionEvent): Boolean {
    val current = drawn
    if (current == null || (interaction != "scrub" && interaction != "tap")) return super.onTouchEvent(event)
    val scrubs = !current.isRing
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        moved = false
        tracking = false
        if (scrubs) postDelayed(holdStart, HOLD_MS)
      }
      MotionEvent.ACTION_MOVE -> {
        if (tracking) {
          if (liveMode) trackLive(event.x, false) else move(indexAt(event.x, event.y), "move")
        } else if (!moved && hypot(event.x - downX, event.y - downY) > slop) {
          moved = true
          removeCallbacks(holdStart)
          // Only a sideways drag scrubs; a vertical one belongs to the scroll view.
          val dx = abs(event.x - downX)
          val dy = abs(event.y - downY)
          val alongAxis = if (current.horizontalGuides) dx > dy else dy > dx
          if (scrubs && alongAxis) beginTrack(event.x, event.y)
        }
      }
      MotionEvent.ACTION_UP -> {
        removeCallbacks(holdStart)
        if (tracking) {
          endTrack()
        } else if (!moved && interaction == "tap" && !liveMode) {
          tapAt(event.x, event.y)
          performClick()
        }
      }
      MotionEvent.ACTION_CANCEL -> {
        removeCallbacks(holdStart)
        if (tracking) endTrack()
      }
    }
    return true
  }

  override fun performClick(): Boolean = super.performClick()

  private fun beginTrack(x: Float, y: Float) {
    if (tracking || !isAttachedToWindow) return
    tracking = true
    touching = true
    // Keeps an enclosing scroll view from taking the rest of the gesture.
    parent?.requestDisallowInterceptTouchEvent(true)
    if (liveMode) {
      trackLive(x, false)
      return
    }
    move(indexAt(x, y), "begin")
  }

  private fun endTrack() {
    tracking = false
    touching = false
    if (liveMode) {
      trackLive(0f, true)
      return
    }
    if (interaction == "scrub") {
      select(-1, animated = true)
      emit(-1, 0f, "end")
    } else {
      emit(selected, anchor(selected), "end")
    }
  }

  private fun move(index: Int, phase: String) {
    if (index < 0 || index == selected) return
    select(index, animated = true)
    // A tick per point helps on a dozen points; on thousands it would buzz.
    if (phase == "begin" || selectableTotal() <= 200) tick()
    emit(index, anchor(index), phase)
  }

  private fun selectableTotal(): Int = if (samplesMode) samples.count.toInt() else model.selectableCount

  private fun tapAt(x: Float, y: Float) {
    val hit = indexAt(x, y)
    val next = if (hit == selected) -1 else hit
    if (next == selected) return
    select(next, animated = true)
    tick()
    emit(next, anchor(next), "tap")
  }

  private fun tick() {
    val feedback =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) HapticFeedbackConstants.SEGMENT_TICK
      else HapticFeedbackConstants.CLOCK_TICK
    performHapticFeedback(feedback)
  }

  /**
   * Reports a pixel position in layout units, like the other hosts. Scrub moves are coalesced to
   * one per `selectInterval`; the latest always arrives, and every other phase goes at once.
   */
  private fun emit(index: Int, x: Float, phase: String) {
    val now = android.os.SystemClock.uptimeMillis()
    if (phase == "move" && selectInterval > 0) {
      val wait = lastEmit + (selectInterval * 1000).toLong() - now
      if (wait <= 0 && pendingPhase == null) {
        lastEmit = now
        onSelect?.invoke(index, x / density, phase)
      } else {
        val scheduled = pendingPhase != null
        pendingIndex = index
        pendingX = x
        pendingPhase = phase
        if (!scheduled) postDelayed(flushEmit, max(wait, 0L))
      }
      return
    }
    if (phase == "end" || phase == "tap") {
      removeCallbacks(flushEmit)
      pendingPhase = null
    } else {
      flushPending()
    }
    lastEmit = now
    onSelect?.invoke(index, x / density, phase)
  }

  private fun flushPending() {
    removeCallbacks(flushEmit)
    val phase = pendingPhase ?: return
    pendingPhase = null
    lastEmit = android.os.SystemClock.uptimeMillis()
    onSelect?.invoke(pendingIndex, pendingX / density, phase)
  }

  private fun indexAt(x: Float, y: Float): Int {
    val current = model
    return when {
      current.isBar -> {
        val along = if (current.vertical) x / max(width, 1) else y / max(height, 1)
        ChartGeometry.nearest(current.slots, along.toDouble())
      }
      current.isRing -> ringIndexAt(current, x, y)
      samplesMode -> {
        samples.updateView(width.toDouble())
        samples.nearest((x / max(width, 1)).toDouble()).toInt()
      }
      else -> ChartGeometry.nearest(current.pointX, (x / max(width, 1)).toDouble())
    }
  }

  private fun ringIndexAt(current: ChartModel, x: Float, y: Float): Int {
    val dx = (x - ringCenterX()).toDouble()
    val dy = (y - ringCenterY(current)).toDouble()
    val distance = hypot(dx, dy)
    if (abs(distance - ringRadius(current)) > ringThicknessPx(current) / 2 + 14 * density) return -1
    val turn = ChartGeometry.ringTurn(current.ringSweep)
    val start = Math.toRadians(ChartGeometry.ringStartDegrees(current.ringSweep).toDouble())
    var angle = atan2(dy, dx) - start
    while (angle < 0) angle += 2 * Math.PI
    val fraction = angle / (2 * Math.PI * turn)
    for (segment in 0 until current.segmentCount) {
      if (fraction >= current.segments[segment * 2] && fraction <= current.segments[segment * 2 + 1]) return segment
    }
    return -1
  }

  /** The point's x in this view in pixels, where a tooltip anchors. */
  private fun anchor(index: Int): Float {
    val current = model
    return when {
      current.isBar ->
        if (index !in current.slots.indices) 0f
        else if (current.vertical) (current.slots[index] * width).toFloat()
        else width / 2f
      current.isRing -> width / 2f
      else -> (unitPointX(index) ?: 0f) * width
    }
  }

  // Accessibility

  override fun dispatchHoverEvent(event: MotionEvent): Boolean =
    helper.dispatchHoverEvent(event) || super.dispatchHoverEvent(event)

  override fun dispatchKeyEvent(event: KeyEvent): Boolean =
    helper.dispatchKeyEvent(event) || super.dispatchKeyEvent(event)

  override fun onFocusChanged(gainFocus: Boolean, direction: Int, previouslyFocusedRect: Rect?) {
    super.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
    helper.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
  }

  /** Bounds of one point column, category or segment, for TalkBack's focus rectangle. */
  private fun nodeBounds(index: Int, out: Rect) {
    val current = model
    when {
      current.isRing -> ringBounds(current, index, out)
      current.isBar && !current.vertical -> {
        val (low, high) = column(current.slots, index, height.toFloat())
        out.set(0, low, width, high)
      }
      else -> {
        val (low, high) = column(if (current.isBar) current.slots else current.pointX, index, width.toFloat())
        out.set(low, 0, high, height)
      }
    }
    if (out.width() < 1) out.right = out.left + 1
    if (out.height() < 1) out.bottom = out.top + 1
  }

  /** The span between the midpoints to a position's neighbours. */
  private fun column(positions: DoubleArray, index: Int, length: Float): Pair<Int, Int> {
    val low = if (index <= 0) 0.0 else (positions[index - 1] + positions[index]) / 2
    val high = if (index >= positions.size - 1) 1.0 else (positions[index] + positions[index + 1]) / 2
    return floor(low * length).toInt() to ceil(high * length).toInt()
  }

  private fun ringBounds(current: ChartModel, index: Int, out: Rect) {
    val radius = ringRadius(current)
    val cx = ringCenterX()
    val cy = ringCenterY(current)
    val pad = ringThicknessPx(current) / 2f
    val start = ChartGeometry.ringStartDegrees(current.ringSweep).toDouble()
    val total = 360.0 * ChartGeometry.ringTurn(current.ringSweep)
    val from = current.segments[index * 2]
    val to = max(current.segments[index * 2 + 1], from)
    var left = Float.MAX_VALUE
    var top = Float.MAX_VALUE
    var right = -Float.MAX_VALUE
    var bottom = -Float.MAX_VALUE
    for (sample in 0..RING_SAMPLES) {
      val angle = Math.toRadians(start + (from + (to - from) * sample / RING_SAMPLES) * total)
      val x = cx + radius * cos(angle).toFloat()
      val y = cy + radius * sin(angle).toFloat()
      left = min(left, x)
      top = min(top, y)
      right = max(right, x)
      bottom = max(bottom, y)
    }
    out.set(floor(left - pad).toInt(), floor(top - pad).toInt(), ceil(right + pad).toInt(), ceil(bottom + pad).toInt())
  }

  /** In samples mode TalkBack reads ranges of samples (`pointLabels` has one label per range). */
  private fun binBounds(bin: Int, out: Rect) {
    samples.refreshBins()
    samples.updateView(width.toDouble())
    val total = samples.count
    val bins = min(samples.config.accessibilityBins.toLong(), total)
    if (bins <= 0) {
      out.set(0, 0, 1, 1)
      return
    }
    val first = samples.firstIndex + bin * total / bins
    val last = samples.firstIndex + (bin + 1) * total / bins - 1
    val firstX = if (liveMode) samples.liveUnitX(first, liveHeadX) else samples.view.unitX(first)
    val lastX = if (liveMode) samples.liveUnitX(last, liveHeadX) else samples.view.unitX(last)
    val left = (firstX * width).toInt().coerceIn(0, width)
    val right = (lastX * width).toInt().coerceIn(left + 1, max(width, left + 1))
    out.set(left, 0, right, height)
  }

  private inner class ChartAccessibility : ExploreByTouchHelper(this@ChartCanvasView) {
    private val nodeCount: Int
      get() = if (samplesMode) min(pointLabels.size, samples.count.toInt()) else min(model.selectableCount, pointLabels.size)

    override fun getVirtualViewAt(x: Float, y: Float): Int {
      val index = indexAt(x, y)
      if (samplesMode) {
        val bin = samples.binOf(index.toLong())
        return if (bin in 0 until nodeCount) bin else ExploreByTouchHelper.INVALID_ID
      }
      return if (index in 0 until nodeCount) index else ExploreByTouchHelper.INVALID_ID
    }

    override fun getVisibleVirtualViews(virtualViewIds: MutableList<Int>) {
      for (index in 0 until nodeCount) virtualViewIds.add(index)
    }

    override fun onPopulateNodeForVirtualView(virtualViewId: Int, node: AccessibilityNodeInfoCompat) {
      val bounds = Rect()
      if (virtualViewId in 0 until nodeCount) {
        node.contentDescription = pointLabels[virtualViewId]
        if (samplesMode) binBounds(virtualViewId, bounds) else nodeBounds(virtualViewId, bounds)
        node.isSelected = if (samplesMode) selected >= 0 && samples.binOf(selected.toLong()) == virtualViewId else virtualViewId == selected
        node.addAction(AccessibilityNodeInfoCompat.ACTION_CLICK)
        node.isClickable = true
      } else {
        node.contentDescription = ""
        bounds.set(0, 0, 1, 1)
      }
      @Suppress("DEPRECATION")
      node.setBoundsInParent(bounds)
    }

    override fun onPerformActionForVirtualView(virtualViewId: Int, action: Int, arguments: Bundle?): Boolean {
      if (action != AccessibilityNodeInfoCompat.ACTION_CLICK || virtualViewId !in 0 until nodeCount) return false
      val index = if (samplesMode) {
        samples.refreshBins()
        samples.binPeaks.getOrNull(virtualViewId)?.toInt() ?: return false
      } else {
        virtualViewId
      }
      select(index, animated = true)
      emit(index, anchor(index), "accessibility")
      invalidateVirtualView(virtualViewId)
      sendEventForVirtualView(virtualViewId, AccessibilityEvent.TYPE_VIEW_CLICKED)
      return true
    }

    override fun onPopulateNodeForHost(node: AccessibilityNodeInfoCompat) {
      val label = if (samplesMode) samples.binOf(selected.toLong()) else selected
      val state = if (selected >= 0 && label in pointLabels.indices) pointLabels[label] else summary
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        node.contentDescription = spokenLabel
        node.stateDescription = state
      } else {
        node.contentDescription = listOf(spokenLabel, state).filter { it.isNotEmpty() }.joinToString(", ")
      }
    }
  }

  private companion object {
    const val NONE = 0
    const val ENTRY = 1
    const val CHANGE = 2
    const val FINISHED = 1e9f
    const val DOT_APPEAR_MS = 200f
    const val GLIDE_MS = 120f
    const val FADE_MS = 150f
    const val SELECTION_MS = 200f
    const val PULSE_MS = 1600L
    const val HOLD_MS = 180L
    /** Opacity of a live line right of the scrub. */
    const val LIVE_SCRUB_DIM = 0.35f
    const val RING_SAMPLES = 16
    const val DEFAULT_TRACK = 0x14000000
    const val DEFAULT_GRID = 0x1F000000
    const val DEFAULT_REFERENCE = -0x67000000 // 0x99000000
    val EMPTY_FLOATS = FloatArray(0)
    val REVEAL_EASE = PathInterpolator(0.65f, 0f, 0.35f, 1f)
    val CHANGE_EASE = PathInterpolator(0.2f, 0f, 0f, 1f)
    val PULSE_EASE = PathInterpolator(0f, 0f, 0.58f, 1f)

    fun progress(elapsed: Float, duration: Float): Float =
      if (duration <= 0f) 1f else (elapsed / duration).coerceIn(0f, 1f)

    fun lerp(from: Float, to: Float, t: Float): Float = from + (to - from) * t

    fun withAlpha(color: Int, alpha: Float): Int =
      (color and 0x00FFFFFF) or ((alpha.coerceIn(0f, 1f) * 255).roundToInt() shl 24)
  }
}
