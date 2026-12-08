package com.margelo.nitro.uikit

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.view.View
import android.view.animation.LinearInterpolator
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** An arc that turns while attached and animating. It stays still when motion is reduced. */
private class BusyArcView(context: Context) : View(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    color = Color.GRAY
  }
  private val bounds = RectF()
  private var turn = 0f
  private val animator = ValueAnimator.ofFloat(0f, 360f).apply {
    duration = 900
    repeatCount = ValueAnimator.INFINITE
    interpolator = LinearInterpolator()
    addUpdateListener {
      turn = it.animatedValue as Float
      invalidate()
    }
  }
  var diameter = 20f
  var animating = true
    set(value) { field = value; updateAnimation() }
  var tint: Int
    get() = paint.color
    set(value) { paint.color = value; invalidate() }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  private fun updateAnimation() {
    val shouldRun = animating && isAttachedToWindow
    if (shouldRun && !animator.isStarted) animator.start()
    if (!shouldRun && animator.isStarted) animator.cancel()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    updateAnimation()
  }

  override fun onDetachedFromWindow() {
    animator.cancel()
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    val side = minOf(width, height, (diameter * resources.displayMetrics.density).toInt()).toFloat()
    val stroke = side / 9f
    paint.strokeWidth = stroke
    val left = (width - side) / 2f + stroke
    val top = (height - side) / 2f + stroke
    bounds.set(left, top, left + side - 2 * stroke, top + side - 2 * stroke)
    canvas.drawArc(bounds, turn - 90f, 270f, false, paint)
  }
}

class HybridNativeBusyIndicator private constructor(
  private val indicator: BusyArcView,
  override val nativeState: ViewState,
) : HybridNativeBusyIndicatorSpec(), NativeView, ViewOperations by nativeState {
  override var color: Double? = null
    set(value) { field = value; indicator.tint = value?.rgbaToArgb() ?: Color.GRAY }
  override var diameter: Double = 20.0
    set(value) {
      field = value
      indicator.diameter = value.toFloat()
      nativeState.layoutNode.markDirty()
      indicator.invalidate()
    }
  override var animating: Boolean = true
    set(value) { field = value; indicator.animating = value }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeBusyIndicatorSpec.Companion {
    override fun constructor(): HybridNativeBusyIndicator {
      val indicator = BusyArcView(AndroidHost.context)
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        fun fit(limit: Float, mode: Int): Float = when {
          !limit.isFinite() || mode == 0 -> indicator.diameter
          mode == 1 -> limit
          else -> minOf(limit, indicator.diameter)
        }
        val measuredWidth = fit(width, widthMode)
        val measuredHeight = fit(height, heightMode)
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativeBusyIndicator(indicator, ViewState(indicator, measure))
    }
  }
}
