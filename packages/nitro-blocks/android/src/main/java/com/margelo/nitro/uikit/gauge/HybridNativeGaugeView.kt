package com.margelo.nitro.uikit

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Build
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.ProgressBar
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** Track and progress arcs. Value changes animate unless motion is reduced. */
private class GaugeRingView(context: Context) : View(context) {
  private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    color = Color.LTGRAY
  }
  private val arcPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    color = Color.BLACK
  }
  private val oval = RectF()
  private var sweep = 0f
  private var animator: ValueAnimator? = null
  private var appliedTarget: Float? = null

  var sizeName = "md"
  var animating = true
  var spokenLabel: String? = null
  var spokenValue: String? = null

  fun diameter(): Float = when (sizeName) {
    "sm" -> 48f
    "lg" -> 120f
    else -> 84f
  }

  fun strokeDp(): Float = when (sizeName) {
    "sm" -> 4f
    "lg" -> 10f
    else -> 7f
  }

  var trackTint: Int
    get() = trackPaint.color
    set(value) {
      trackPaint.color = value
      invalidate()
    }

  var indicatorTint: Int
    get() = arcPaint.color
    set(value) {
      arcPaint.color = value
      invalidate()
    }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    accessibilityDelegate = object : AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        info.className = ProgressBar::class.java.name
        info.contentDescription = spokenLabel
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          AccessibilityNodeInfoCompat.wrap(info).stateDescription = spokenValue
        } else if (!spokenValue.isNullOrEmpty()) {
          info.contentDescription = listOfNotNull(spokenLabel, spokenValue).joinToString(", ")
        }
        info.rangeInfo = AccessibilityNodeInfo.RangeInfo.obtain(
          AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_FLOAT,
          0f,
          1f,
          appliedTarget ?: sweep,
        )
      }
    }
  }

  fun setProgress(next: Float) {
    val target = next.coerceIn(0f, 1f)
    val shouldAnimate = animating && isAttachedToWindow && appliedTarget != null
    if (shouldAnimate && appliedTarget == target) return
    appliedTarget = target
    animator?.cancel()
    animator = null
    if (!shouldAnimate) {
      sweep = target
      invalidate()
      return
    }
    animator = ValueAnimator.ofFloat(sweep, target).apply {
      duration = 350
      addUpdateListener {
        sweep = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun onDetachedFromWindow() {
    animator?.cancel()
    animator = null
    appliedTarget?.let { sweep = it }
    invalidate()
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    val stroke = strokeDp() * resources.displayMetrics.density
    trackPaint.strokeWidth = stroke
    arcPaint.strokeWidth = stroke
    val inset = stroke / 2f
    oval.set(inset, inset, width - inset, height - inset)
    if (oval.width() <= 0f || oval.height() <= 0f) return
    canvas.drawArc(oval, 0f, 360f, false, trackPaint)
    if (sweep > 0f) {
      canvas.drawArc(oval, -90f, sweep * 360f, false, arcPaint)
    }
  }
}

class HybridNativeGaugeView private constructor(
  private val ring: GaugeRingView,
  override val nativeState: ViewState,
) : HybridNativeGaugeViewSpec(), NativeView, ViewOperations by nativeState {
  override var progress: Double = 0.0
  override var size: String = "md"
    set(value) {
      if (field == value) return
      field = value
      ring.sizeName = value
      nativeState.layoutNode.markDirty()
    }
  override var animating: Boolean = true
  override var label: String = ""
  override var valueText: String = ""
  override var trackColor: Double? = null
  override var indicatorColor: Double? = null

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    ring.sizeName = size
    ring.animating = animating
    ring.spokenLabel = label
    ring.spokenValue = valueText
    ring.trackTint = trackColor?.rgbaToArgb() ?: Color.LTGRAY
    ring.indicatorTint = indicatorColor?.rgbaToArgb() ?: Color.BLACK
    ring.contentDescription = label
    ring.setProgress(progress.toFloat())
  }

  companion object : HybridNativeGaugeViewSpec.Companion {
    override fun constructor(): HybridNativeGaugeView {
      val ring = GaugeRingView(AndroidHost.context)
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        val side = ring.diameter()
        fun fit(limit: Float, mode: Int): Float = when {
          !limit.isFinite() || mode == 0 -> side
          mode == 1 -> limit
          else -> minOf(limit, side)
        }
        val measuredWidth = fit(width, widthMode)
        val measuredHeight = fit(height, heightMode)
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativeGaugeView(ring, ViewState(ring, measure))
    }
  }
}
