package com.margelo.nitro.uikit

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

/** What a live line draws around its tip, from its props. */
internal data class LiveStyle(
  val dot: Boolean = true,
  val pulse: Boolean = true,
  val arrows: Boolean = false,
  /** Parts that take the momentum color. */
  val tintBadge: Boolean = true,
  val tintLine: Boolean = false,
  /** `none`, `accent` or `minimal`. */
  val badge: String = "none",
  val badgeTail: Boolean = true,
  val badgeText: String = "",
  val valueGuide: Boolean = false,
  val referenceValue: Double = Double.NaN,
  val referenceLabel: String = "",
  val referenceColor: Int = Color.GRAY,
  /** `none`, `loading` or `empty`. */
  val placeholder: String = "none",
  val emptyText: String = "",
  /** ARGB, or null for the line color. */
  val badgeColor: Int? = null,
  val positiveColor: Int = 0xFF22C55E.toInt(),
  val negativeColor: Int = 0xFFEF4444.toInt(),
  val textColor: Int = 0x99000000.toInt(),
)

/** Receives, for every frame a live line draws, where its line ended and where the dot and ring were drawn. */
internal fun interface TipSink {
  fun record(heads: Int, dotDistance: Double, ringDistance: Double)
}

/**
 * What a live line draws around its tip, in the same `onDraw` as the line: the dot, the ring, the
 * arrows and the badge sit at the heads `buildLive` returned with the path, so they cannot drift
 * from where the line ends. Everything is a function of one core step; nothing here animates on its
 * own. Paints and paths are reused, so a frame allocates nothing.
 */
internal class LiveOverlay(private val density: Float) {
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val halo = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.FILL
    setShadowLayer(3 * density, 0f, density, 0x26000000)
  }
  private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    textSize = 11 * density
    typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
    fontFeatureSettings = "tnum"
    textAlign = Paint.Align.CENTER
  }
  private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = 11 * density }
  private val guideDash = DashPathEffect(floatArrayOf(4 * density, 4 * density), 0f)
  private val referenceDash = DashPathEffect(floatArrayOf(6 * density, 4 * density), 0f)
  private val chevron = Path()
  private val badgePath = Path()
  private val pill = RectF()
  private val placeholderPath = Path()
  private var badgeWidth = 0f
  private var measuredText = ""
  /** The tip's opacity: dims while a finger scrubs. */
  private var tipLevel = 1f
  /** The scrub label, formatted in JavaScript. */
  var scrubLabel = ""

  /** Pixels right of the head the plot keeps free for the badge or the arrows. */
  fun headInset(style: LiveStyle): Float {
    if (style.badge != "none") {
      measure(style.badgeText)
      return 16 * density + max(badgeWidth, 44 * density) + 4 * density
    }
    return (if (style.arrows) 32 else 12) * density
  }

  private fun measure(value: String) {
    if (value == measuredText) return
    measuredText = value
    // Digits are tabular: the width only changes with the number of characters.
    val template = buildString(value.length) { for (char in value) append(if (char.isDigit()) '0' else char) }
    badgeWidth = ceil(text.measureText(template)) + 20 * density
  }

  /**
   * Draws one frame. `heads` holds x, y in view pixels per series (NaN for none); `scrubX`/`scrubY`
   * is the finger's point on the line (NaN when not scrubbing).
   */
  fun draw(
    canvas: Canvas,
    frame: DoubleArray,
    heads: FloatArray,
    count: Int,
    model: ChartModel,
    hidden: BooleanArray,
    haloColor: Int,
    w: Float,
    h: Float,
    style: LiveStyle,
    samples: ChartSamples,
    now: Double,
    scrubX: Float,
    scrubY: Float,
    scrubColor: Int,
    reducedMotion: Boolean,
    dt: Double,
    sink: TipSink?,
    probeEndpoints: FloatArray,
  ) {
    val single = count == 1
    val dataOpacity = frame[ChartCore.FRAME_DATA_OPACITY].toFloat()
    val hasHead = samples.hasHead
    val accent = model.color(0)
    val tint = frame[ChartCore.FRAME_TINT].toFloat()
    val momentumColor = if (tint >= 0) style.positiveColor else style.negativeColor
    val scrubbing = !scrubX.isNaN()
    // The tip dims while a finger scrubs, eased the same at any frame rate.
    val tipTarget = if (scrubbing) 0.35f else 1f
    tipLevel += (tipTarget - tipLevel) * (1 - 0.75.pow(dt.coerceIn(0.0, 0.05) * 60)).toFloat()
    if (reducedMotion || abs(tipLevel - tipTarget) < 0.01f) tipLevel = tipTarget
    val tipOpacity = tipLevel * dataOpacity
    val pulse = frame[ChartCore.FRAME_PULSE].toFloat()

    // The placeholder sits under everything.
    val revealing = hasHead && dataOpacity < 1f
    if (revealing || (!hasHead && style.placeholder != "none")) {
      val loading = revealing || style.placeholder == "loading"
      drawPlaceholder(canvas, style, samples, w, h, now, reducedMotion, loading, if (revealing) 1 - dataOpacity else 1f)
    }

    val headX = if (count > 0) heads[0] else Float.NaN
    val headY = if (count > 0) heads[1] else Float.NaN
    val solo = single && !headX.isNaN() && !headY.isNaN()

    // The dashed guide at the head's value.
    if (solo && style.valueGuide) {
      stroke.pathEffect = guideDash
      stroke.strokeWidth = density
      stroke.color = withAlpha(accent, 0.4f * dataOpacity)
      val y = headY.roundToInt() + 0.5f
      canvas.drawLine(0f, y, headX, y, stroke)
      stroke.pathEffect = null
    }

    // The reference line and its label.
    val low = frame[ChartCore.FRAME_MIN]
    val high = frame[ChartCore.FRAME_MAX]
    if (hasHead && style.referenceValue.isFinite() && high > low) {
      val unit = SampleView.unitY(style.referenceValue, low, high)
      if (unit in 0.0..1.0) {
        val y = (unit * h).toFloat()
        stroke.pathEffect = referenceDash
        stroke.strokeWidth = density
        stroke.color = withAlpha(style.referenceColor, 0.6f * dataOpacity)
        canvas.drawLine(0f, y, w, y, stroke)
        stroke.pathEffect = null
        if (style.referenceLabel.isNotEmpty()) {
          label.color = withAlpha(style.referenceColor, Color.alpha(style.referenceColor) / 255f * dataOpacity)
          val above = y > 16 * density
          canvas.drawText(style.referenceLabel, 4 * density, if (above) y - 4 * density else y + 13 * density, label)
        }
      }
    }

    // Dots and rings, exactly at each head.
    val coreRadius = (if (single) 3.5f else 3f) * density
    val haloRadius = (if (single) 6.5f else 5f) * density
    var measuredHeads = 0
    var dotDistance = 0.0
    var ringDistance = Double.NaN
    for (series in 0 until count) {
      val x = heads[series * 2]
      val y = heads[series * 2 + 1]
      if (!style.dot || x.isNaN() || y.isNaN() || (series < hidden.size && hidden[series])) continue
      val base = model.color(series)
      val color = if (series == 0 && style.tintLine) mix(base, momentumColor, abs(tint)) else base
      val pulsing = style.pulse && pulse >= 0f && !scrubbing
      val ringX = x
      val ringY = y
      if (pulsing) {
        val radius = (if (single) 9 + 12 * pulse else 9 + 10 * pulse) * density
        stroke.strokeWidth = 1.5f * density
        stroke.color = withAlpha(color, (if (single) 0.35f else 0.3f) * (1 - pulse) * dataOpacity)
        canvas.drawCircle(ringX, ringY, radius, stroke)
      }
      halo.color = withAlpha(haloColor, 0.95f * tipOpacity)
      canvas.drawCircle(x, y, haloRadius, halo)
      fill.color = withAlpha(color, Color.alpha(color) / 255f * tipOpacity)
      canvas.drawCircle(x, y, coreRadius, fill)
      if (sink != null && probeEndpoints.size == count * 2) {
        measuredHeads++
        val dx = probeEndpoints[series * 2] - x
        val dy = probeEndpoints[series * 2 + 1] - y
        val distance = kotlin.math.hypot(dx.toDouble(), dy.toDouble())
        dotDistance = max(dotDistance, if (distance.isFinite()) distance else Double.MAX_VALUE)
        if (pulsing) {
          val offset = kotlin.math.hypot((ringX - x).toDouble(), (ringY - y).toDouble())
          ringDistance = if (ringDistance.isNaN()) offset else max(ringDistance, offset)
        }
      }
    }
    sink?.record(measuredHeads, dotDistance, ringDistance)

    // Momentum arrows: one direction at a time, a wave running outward from the dot.
    val up = frame[ChartCore.FRAME_ARROW_UP].toFloat()
    val down = frame[ChartCore.FRAME_ARROW_DOWN].toFloat()
    val arrowLevel = max(up, down)
    if (solo && style.arrows && arrowLevel > 0.005f) {
      val direction = if (up >= down) 1 else -1
      stroke.strokeWidth = 2.5f * density
      for (index in 0..1) {
        val level = arrowLevel * frame[if (index == 0) ChartCore.FRAME_CHEVRON0 else ChartCore.FRAME_CHEVRON1].toFloat() * tipOpacity
        val offset = (if (index == 0) 4 else -4) * direction * density
        val cx = headX + 19 * density
        val cy = headY + offset
        val rise = (if (direction > 0) -1.75f else 1.75f) * density
        chevron.rewind()
        chevron.moveTo(cx - 5 * density, cy - rise)
        chevron.lineTo(cx, cy + rise)
        chevron.lineTo(cx + 5 * density, cy - rise)
        stroke.color = withAlpha(style.textColor, 0.55f * level)
        canvas.drawPath(chevron, stroke)
      }
    }

    // The badge: a pill at a fixed x right of the dot, its tail pointing at the head.
    val badgeValue = frame[ChartCore.FRAME_BADGE]
    if (solo && style.badge != "none" && badgeValue.isFinite() && style.badgeText.isNotEmpty()) {
      measure(style.badgeText)
      val width = max(badgeWidth, 44 * density)
      val height = BADGE_HEIGHT * density
      val badgeY = (SampleView.unitY(badgeValue, low, high) * h).toFloat()
      val centerY = min(max(badgeY, height / 2), h - height / 2)
      val left = headX + 16 * density
      pill.set(left, centerY - height / 2, left + width, centerY + height / 2)
      badgePath.rewind()
      badgePath.addRoundRect(pill, height / 2, height / 2, Path.Direction.CW)
      if (style.badgeTail) {
        // A tail from the pill's left edge to just right of the dot's halo.
        val tipY = min(max(headY, pill.top + 4 * density), pill.bottom - 4 * density)
        badgePath.moveTo(left + 6 * density, centerY - 5 * density)
        badgePath.quadTo(left, centerY - 2 * density, headX + 8 * density, tipY)
        badgePath.quadTo(left, centerY + 2 * density, left + 6 * density, centerY + 5 * density)
        badgePath.close()
      }
      val base = style.badgeColor ?: accent
      val color = if (style.tintBadge) mix(base, momentumColor, abs(tint)) else base
      if (style.badge == "minimal") {
        fill.color = withAlpha(haloColor, tipOpacity)
        canvas.drawPath(badgePath, fill)
        stroke.strokeWidth = density
        stroke.color = withAlpha(color, 0.5f * tipOpacity)
        canvas.drawPath(badgePath, stroke)
        text.color = withAlpha(style.textColor, Color.alpha(style.textColor) / 255f * tipOpacity)
      } else {
        fill.color = withAlpha(color, tipOpacity)
        canvas.drawPath(badgePath, fill)
        text.color = withAlpha(ink(color), tipOpacity)
      }
      val baseline = centerY - (text.ascent() + text.descent()) / 2
      canvas.drawText(style.badgeText, left + width / 2, baseline, text)
    }

    // The scrub crosshair, its dot on the line and the label that follows it.
    if (scrubbing) {
      stroke.strokeWidth = density
      stroke.color = withAlpha(scrubColor, 0.5f)
      canvas.drawLine(scrubX, 0f, scrubX, h, stroke)
      fill.color = accent
      canvas.drawCircle(scrubX, scrubY, 4 * density, fill)
      stroke.strokeWidth = 2 * density
      stroke.color = haloColor
      canvas.drawCircle(scrubX, scrubY, 4 * density, stroke)
      if (scrubLabel.isNotEmpty()) {
        // Above the plot, centered on the finger and kept inside the view's width.
        text.color = style.textColor
        val half = ceil(text.measureText(scrubLabel)) / 2 + 6 * density
        val x = min(max(scrubX, half), max(w - half, half))
        canvas.drawText(scrubLabel, x, -11 * density - (text.ascent() + text.descent()) / 2, text)
      }
    }
  }

  /** The loading wave (breathing) or the empty line with a gap around its text. */
  private fun drawPlaceholder(canvas: Canvas, style: LiveStyle, samples: ChartSamples, w: Float, h: Float, now: Double, reducedMotion: Boolean, loading: Boolean, opacity: Float) {
    samples.placeholder(if (loading && !reducedMotion) now else 0.0, w, h, placeholderPath)
    val breathing = if (loading && !reducedMotion) 0.22f + 0.12f * sin(now * 2.4).toFloat() else 0.22f
    stroke.strokeWidth = 2 * density
    stroke.color = withAlpha(style.textColor, breathing * opacity)
    canvas.save()
    if (!loading && style.emptyText.isNotEmpty()) {
      label.textSize = 13 * density
      val width = ceil(label.measureText(style.emptyText))
      val left = (w - width) / 2 - 10 * density
      canvas.clipOutRect(left, h / 2 - 12 * density, left + width + 20 * density, h / 2 + 12 * density)
      canvas.drawPath(placeholderPath, stroke)
      canvas.restore()
      label.color = style.textColor
      label.textAlign = Paint.Align.CENTER
      canvas.drawText(style.emptyText, w / 2, h / 2 - (label.ascent() + label.descent()) / 2, label)
      label.textAlign = Paint.Align.LEFT
      label.textSize = 11 * density
      return
    }
    canvas.drawPath(placeholderPath, stroke)
    canvas.restore()
  }

  companion object {
    const val BADGE_HEIGHT = 22f

    fun withAlpha(color: Int, alpha: Float): Int =
      (color and 0x00FFFFFF) or ((alpha.coerceIn(0f, 1f) * 255).roundToInt() shl 24)

    fun mix(from: Int, to: Int, amount: Float): Int {
      if (amount <= 0f) return from
      val t = amount.coerceIn(0f, 1f)
      fun channel(shift: Int): Int {
        val a = (from shr shift) and 0xFF
        val b = (to shr shift) and 0xFF
        return (a + (b - a) * t).roundToInt() and 0xFF
      }
      return (channel(24) shl 24) or (channel(16) shl 16) or (channel(8) shl 8) or channel(0)
    }

    /** White or near-black text, whichever reads better on `fill`. */
    private fun ink(fill: Int): Int {
      val luminance = 0.2126f * Color.red(fill) / 255f + 0.7152f * Color.green(fill) / 255f + 0.0722f * Color.blue(fill) / 255f
      return if (luminance > 0.6f) 0xFF141414.toInt() else Color.WHITE
    }
  }
}
