package com.margelo.nitro.uikit

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.widget.LinearLayout
import com.google.android.material.slider.LabelFormatter
import com.google.android.material.slider.RangeSlider as MaterialRangeSlider
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAndForget
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Live-coloured histogram bars rendered natively above the Material RangeSlider track. */
private class RangeHistogramView(context: Context) : View(context) {
  private val activePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val inactivePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val barRect = RectF()
  private val density = resources.displayMetrics.density

  var bins: FloatArray = FloatArray(0)
    set(value) { field = value; invalidate() }
  var lowValue = 0f
  var highValue = 1f
  var trackPaddingPx = 0f
  var activeColor = 0xFF0054C6.toInt()
    set(value) { field = value; activePaint.color = value; invalidate() }
  var inactiveColor = 0xFFE8EAF0.toInt()
    set(value) { field = value; inactivePaint.color = value; invalidate() }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    activePaint.color = activeColor
    inactivePaint.color = inactiveColor
  }

  fun setRange(low: Float, high: Float) {
    if (abs(lowValue - low) < 1e-4f && abs(highValue - high) < 1e-4f) return
    lowValue = low
    highValue = high
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val count = bins.size
    if (count == 0 || width <= 0 || height <= 0) return
    val isRtl = layoutDirection == LAYOUT_DIRECTION_RTL
    val startX = trackPaddingPx
    val span = max(1f, width - trackPaddingPx * 2f)
    val gap = (if (count > 30) 1.5f else 2.5f) * density
    val totalGap = gap * max(0, count - 1)
    val barWidth = max(1.5f * density, (span - totalGap) / count)
    val maxH = max(4f * density, height.toFloat() - 2f * density)
    val radius = min(barWidth * 0.45f, 2.5f * density)

    for (i in 0 until count) {
      val norm = bins[i].coerceIn(0f, 1f)
      val barH = if (norm <= 0.001f) 2f * density else max(3f * density, norm * maxH)
      val centerT = (i + 0.5f) / count
      val inRange = centerT >= lowValue - 1e-4f && centerT <= highValue + 1e-4f
      val visualIdx = if (isRtl) count - 1 - i else i
      val left = startX + visualIdx * (barWidth + gap)
      barRect.set(left, height - barH, left + barWidth, height.toFloat())
      canvas.drawRoundRect(barRect, radius, radius, if (inRange) activePaint else inactivePaint)
    }
  }
}

private class KitMaterialRangeSlider(context: Context) : MaterialRangeSlider(context) {
  var cancelled = false
  var handlingTouch = false
    private set

  override fun onTouchEvent(event: MotionEvent): Boolean {
    cancelled = event.actionMasked == MotionEvent.ACTION_CANCEL
    handlingTouch = event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)
    return try {
      super.onTouchEvent(event)
    } finally {
      handlingTouch = false
    }
  }
}

private class RangeSliderContainer(context: Context) : LinearLayout(context) {
  val histogramView = RangeHistogramView(context)
  val slider = KitMaterialRangeSlider(context)
  private val density = resources.displayMetrics.density
  private var histogramHeightDp = 0.0

  init {
    orientation = VERTICAL
    clipChildren = false
    clipToPadding = false
    slider.valueFrom = 0f
    slider.valueTo = 1f
    slider.setValues(0f, 1f)
    slider.setMinSeparationValue(0f)
    // The kit draws its own value tooltip (`showValueTooltip`). Material's floating label would
    // duplicate it and, without live drag reports, show the pre-drag value while dragging.
    slider.labelBehavior = LabelFormatter.LABEL_GONE

    histogramView.visibility = GONE
    addView(histogramView, LayoutParams(LayoutParams.MATCH_PARENT, 0))
    addView(slider, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
  }

  fun updateHistogramLayout(hasBins: Boolean, heightDp: Double) {
    histogramHeightDp = heightDp
    val show = hasBins && heightDp > 0.0
    histogramView.visibility = if (show) VISIBLE else GONE
    val targetPx = if (show) (heightDp * density).roundToInt() else 0
    val params = histogramView.layoutParams
    if (params.height != targetPx) {
      params.height = targetPx
      histogramView.layoutParams = params
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    histogramView.trackPaddingPx = slider.trackSidePadding.toFloat()
  }
}

class HybridNativeRangeSlider private constructor(
  private val container: RangeSliderContainer,
  override val nativeState: ViewState,
) : HybridNativeRangeSliderSpec(), NativeView, ViewOperations by nativeState {
  private val slider = container.slider
  private val histogramView = container.histogramView
  private var writing = false
  private var touching = false
  private var lowDesc = ""
  private var highDesc = ""
  private var lastLow = 0f
  private var lastHigh = 1f
  private var lastHapticValue = -1f
  private var pendingLow = 0.0
  private var pendingHigh = 1.0
  private var pendingThumb = RangeThumb.MIN
  private var hasPendingTouchChange = false
  private var notifiedLow = Double.NaN
  private var notifiedHigh = Double.NaN

  override var label: String = ""
    set(value) { field = value; updateContentDescription() }
  override var minLabel: String = "Minimum"
    set(value) { field = value; updateContentDescription() }
  override var maxLabel: String = "Maximum"
    set(value) { field = value; updateContentDescription() }
  override var disabled: Boolean = false
    set(value) {
      field = value
      slider.isEnabled = !value
      if (value) finishTracking(false)
    }
  override var liveDrag: Boolean = false
  override var reducedMotion: Boolean = false
  override var stepFraction: Double = 0.0
  override var minDistanceFraction: Double = 0.0
    set(value) {
      field = value.coerceIn(0.0, 1.0)
      slider.setMinSeparationValue(field.toFloat())
    }
  override var activeColor: Double = 0x0054C6FF.toDouble()
    set(value) {
      field = value
      val color = selectionColor(value)
      slider.trackActiveTintList = ColorStateList.valueOf(color)
      slider.haloTintList = ColorStateList.valueOf((color and 0x00ffffff) or 0x33000000)
    }
  override var inactiveColor: Double = 0xE8EAF0FF.toDouble()
    set(value) {
      field = value
      slider.trackInactiveTintList = ColorStateList.valueOf(selectionColor(value))
    }
  override var thumbColor: Double = 0xFFFFFFFF.toDouble()
    set(value) {
      field = value
      slider.thumbTintList = ColorStateList.valueOf(selectionColor(value))
    }
  override var thumbBorderColor: Double = 0x787B86FF.toDouble()
    set(value) {
      field = value
      slider.thumbStrokeColor = ColorStateList.valueOf(selectionColor(value))
      slider.thumbStrokeWidth = container.resources.displayMetrics.density
    }
  override var histogramActiveColor: Double = 0x0054C6FF.toDouble()
    set(value) { field = value; histogramView.activeColor = selectionColor(value) }
  override var histogramInactiveColor: Double = 0xE8EAF0FF.toDouble()
    set(value) { field = value; histogramView.inactiveColor = selectionColor(value) }
  override var histogram: DoubleArray = DoubleArray(0)
    set(value) {
      field = value
      histogramView.bins = FloatArray(value.size) { value[it].toFloat() }
      container.updateHistogramLayout(value.isNotEmpty(), histogramHeight)
    }
  override var histogramHeight: Double = 0.0
    set(value) {
      field = max(0.0, value)
      container.updateHistogramLayout(histogram.isNotEmpty(), field)
    }

  override var onStart: Callback<(RangeThumb) -> Unit>? = null
  override var onChange: Callback<(Double, Double, RangeThumb, Boolean) -> Unit>? = null
  override var onEnd: Callback<(Boolean) -> Unit>? = null
  override var onAdjust: Callback<(RangeThumb, Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    slider.setLabelFormatter { value ->
      val values = slider.values
      if (values.size >= 2 && abs(value - values[0]) <= abs(value - values[1])) {
        lowDesc.ifEmpty { String.format("%.0f%%", value * 100f) }
      } else {
        highDesc.ifEmpty { String.format("%.0f%%", value * 100f) }
      }
    }

    slider.addOnChangeListener { _, _, fromUser ->
      if (writing || disabled) return@addOnChangeListener
      val values = slider.values
      if (values.size < 2) return@addOnChangeListener
      var low = values[0].coerceIn(0f, 1f)
      var high = values[1].coerceIn(0f, 1f)
      val minSep = minDistanceFraction.toFloat()

      val thumb = when {
        slider.activeThumbIndex == 1 -> RangeThumb.MAX
        slider.activeThumbIndex == 0 -> RangeThumb.MIN
        abs(low - lastLow) >= abs(high - lastHigh) -> RangeThumb.MIN
        else -> RangeThumb.MAX
      }
      if (slider.handlingTouch && stepFraction > 1e-6) {
        val snapped = applyGestureSnap(low, high, thumb)
        low = snapped.first
        high = snapped.second
      } else if (high - low < minSep) {
        if (thumb == RangeThumb.MIN) low = (high - minSep).coerceAtLeast(0f)
        else high = (low + minSep).coerceAtMost(1f)
      }

      // Histogram stays on the UI thread. JS is not called for every finger sample.
      histogramView.setRange(low, high)
      if (!fromUser) return@addOnChangeListener

      val movedVal = if (thumb == RangeThumb.MIN) low else high
      if (slider.handlingTouch && stepFraction > 1e-6) {
        if (abs(movedVal - lastHapticValue) >= stepFraction.toFloat() * 0.5f) {
          lastHapticValue = movedVal
          val feedback = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            HapticFeedbackConstants.SEGMENT_TICK
          } else {
            HapticFeedbackConstants.CLOCK_TICK
          }
          slider.performHapticFeedback(feedback)
        }
      }

      lastLow = low
      lastHigh = high
      pendingLow = low.toDouble()
      pendingHigh = high.toDouble()
      pendingThumb = thumb
      if (slider.handlingTouch) {
        hasPendingTouchChange = true
        // Live drags report each changed snapped tuple without blocking the UI thread.
        if (liveDrag) emitChange(pendingLow, pendingHigh, thumb, fromTouch = true)
      } else {
        // TalkBack and keyboard adjustments stay independent of touch tracking.
        emitChange(pendingLow, pendingHigh, thumb, fromTouch = false)
      }
    }

    slider.addOnSliderTouchListener(object : MaterialRangeSlider.OnSliderTouchListener {
      override fun onStartTrackingTouch(slider: MaterialRangeSlider) {
        if (touching || disabled) return
        touching = true
        lastHapticValue = -1f
        hasPendingTouchChange = false
        val values = slider.values
        if (values.size >= 2) {
          notifiedLow = values[0].toDouble()
          notifiedHigh = values[1].toDouble()
          lastLow = values[0]
          lastHigh = values[1]
        }
        val thumb = if (slider.activeThumbIndex == 1) RangeThumb.MAX else RangeThumb.MIN
        pendingThumb = thumb
        onStart?.callAndForget(thumb)
      }

      override fun onStopTrackingTouch(slider: MaterialRangeSlider) {
        finishTracking(!this@HybridNativeRangeSlider.slider.cancelled && !disabled)
      }
    })
  }

  /** Mirrors iOS snapNormalized, including the upper endpoint when the span is not a multiple of the step. */
  private fun snapFraction(value: Float): Float {
    val step = stepFraction.toFloat()
    val clamped = value.coerceIn(0f, 1f)
    if (step <= 1e-6f) return clamped
    val snapped = (clamped / step).roundToInt() * step
    if (abs(1f - clamped) < abs(clamped - snapped)) return 1f
    return snapped.coerceIn(0f, 1f)
  }

  /** Snaps the active thumb onto the step grid during a touch. The min-distance clamp is not re-snapped. */
  private fun applyGestureSnap(low: Float, high: Float, thumb: RangeThumb): Pair<Float, Float> {
    val minSep = minDistanceFraction.toFloat()
    val nextLow: Float
    val nextHigh: Float
    if (thumb == RangeThumb.MIN) {
      val maxAllowed = (high - minSep).coerceAtLeast(0f)
      nextLow = snapFraction(low).coerceIn(0f, maxAllowed)
      nextHigh = high
    } else {
      val minAllowed = (low + minSep).coerceAtMost(1f)
      nextLow = low
      nextHigh = snapFraction(high).coerceIn(minAllowed, 1f)
    }
    if (nextLow != low || nextHigh != high) {
      writing = true
      try {
        slider.setValues(nextLow, nextHigh)
      } finally {
        writing = false
      }
    }
    return nextLow to nextHigh
  }

  private fun emitChange(low: Double, high: Double, thumb: RangeThumb, fromTouch: Boolean) {
    if (!notifiedLow.isNaN() && abs(low - notifiedLow) <= 1e-6 && abs(high - notifiedHigh) <= 1e-6) return
    notifiedLow = low
    notifiedHigh = high
    onChange?.callAndForget(low, high, thumb, fromTouch)
  }

  private fun updateContentDescription() {
    slider.contentDescription = listOf(label, "$minLabel, $maxLabel").filter { it.isNotEmpty() }.joinToString(", ")
  }

  private fun finishTracking(completed: Boolean) {
    if (!touching) return
    touching = false
    if (completed && hasPendingTouchChange) {
      emitChange(pendingLow, pendingHigh, pendingThumb, fromTouch = true)
    }
    hasPendingTouchChange = false
    onEnd?.callAndForget(completed)
  }

  override fun setValues(low: Double, high: Double, lowDescription: String, highDescription: String) {
    lowDesc = lowDescription
    highDesc = highDescription
    val clampedLow = low.toFloat().coerceIn(0f, 1f)
    val clampedHigh = high.toFloat().coerceIn(clampedLow, 1f)
    if (touching) return
    histogramView.setRange(clampedLow, clampedHigh)
    writing = true
    try {
      lastLow = clampedLow
      lastHigh = clampedHigh
      val current = slider.values
      if (current.size < 2 || abs(current[0] - clampedLow) > 1e-6f || abs(current[1] - clampedHigh) > 1e-6f) {
        slider.setValues(clampedLow, clampedHigh)
      }
    } finally {
      writing = false
    }
  }

  companion object : HybridNativeRangeSliderSpec.Companion {
    override fun constructor(): HybridNativeRangeSlider {
      val container = RangeSliderContainer(selectionContext())
      selectionTapTarget(container.slider, width = 160)
      return HybridNativeRangeSlider(container, ViewState(container, selectionMeasure(container)))
    }
  }
}
