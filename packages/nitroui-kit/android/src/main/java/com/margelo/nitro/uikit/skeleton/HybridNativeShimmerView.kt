package com.margelo.nitro.uikit

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Shader
import android.view.View
import android.view.animation.LinearInterpolator
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * One moving highlight. It draws nothing while `animating` is false. The gradient is built once
 * per size and color; each frame only moves it with a translation matrix, so drawing allocates
 * nothing.
 */
private class ShimmerOverlayView(context: Context) : View(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val shift = Matrix()
  private var gradient: LinearGradient? = null
  private var band = 0f
  private var phase = 0f
  private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
    duration = 1150
    repeatCount = ValueAnimator.INFINITE
    interpolator = LinearInterpolator()
    addUpdateListener {
      phase = it.animatedValue as Float
      invalidate()
    }
  }

  var highlight: Int = Color.argb(140, 255, 255, 255)
    set(value) {
      if (field == value) return
      field = value
      gradient = null
      invalidate()
    }
  var cycleMillis: Long = 1150
    set(value) {
      if (field == value) return
      field = value
      animator.duration = value
    }
  var animating = false
    set(value) {
      field = value
      sync()
    }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    isClickable = false
  }

  private fun sync() {
    val shouldRun = animating && isAttachedToWindow
    if (shouldRun && !animator.isStarted) animator.start()
    if (!shouldRun && animator.isStarted) animator.cancel()
    invalidate()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    sync()
  }

  override fun onDetachedFromWindow() {
    animator.cancel()
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    gradient = null
  }

  /** The band's gradient at the origin, rebuilt only when the width or the color changes. */
  private fun shader(): LinearGradient {
    gradient?.let { return it }
    band = width * 0.45f
    val built = LinearGradient(0f, 0f, band, 0f, intArrayOf(Color.TRANSPARENT, highlight, Color.TRANSPARENT), STOPS, Shader.TileMode.CLAMP)
    gradient = built
    paint.shader = built
    return built
  }

  override fun onDraw(canvas: Canvas) {
    if (!animating || width <= 0 || height <= 0) return
    val shader = shader()
    shift.setTranslate(-band + (width + band) * phase, 0f)
    shader.setLocalMatrix(shift)
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
  }

  private companion object {
    val STOPS = floatArrayOf(0f, 0.5f, 1f)
  }
}

class HybridNativeShimmerView private constructor(
  private val overlay: ShimmerOverlayView,
  override val nativeState: ViewState,
) : HybridNativeShimmerViewSpec(), NativeView, ViewOperations by nativeState {
  override var animating: Boolean = false
    set(value) {
      field = value
      overlay.animating = value
    }
  override var highlightColor: Double? = null
    set(value) {
      field = value
      overlay.highlight = value?.rgbaToArgb() ?: Color.argb(140, 255, 255, 255)
    }
  override var cycleDuration: Double = 1.15
    set(value) {
      field = value
      overlay.cycleMillis = (value * 1000).toLong().coerceAtLeast(1)
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeShimmerViewSpec.Companion {
    override fun constructor(): HybridNativeShimmerView {
      val overlay = ShimmerOverlayView(AndroidHost.context)
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        fun axis(limit: Float, mode: Int): Float = if (mode == 0 || !limit.isFinite()) 0f else limit
        val measuredWidth = axis(width, widthMode)
        val measuredHeight = axis(height, heightMode)
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativeShimmerView(overlay, ViewState(overlay, measure))
    }
  }
}
