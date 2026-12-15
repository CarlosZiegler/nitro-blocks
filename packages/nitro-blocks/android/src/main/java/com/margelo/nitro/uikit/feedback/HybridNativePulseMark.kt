package com.margelo.nitro.uikit

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Context
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Scales the halo out and back. Cancelled on detach and whenever `animating` is false, which is
 * how reduced motion keeps the mark still. The glyph is not a child of this view.
 */
private class PulseMarkView(context: Context) : View(context) {
  private var scaleXAnimator: ObjectAnimator? = null
  private var scaleYAnimator: ObjectAnimator? = null

  var cycleMillis: Long = 1150
    set(value) {
      if (field == value) return
      field = value
      stop()
      sync()
    }
  var animating = false
    set(value) {
      if (field == value) return
      field = value
      sync()
    }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    isClickable = false
  }

  private fun sync() {
    val shouldRun = animating && isAttachedToWindow && width > 0 && height > 0
    if (!shouldRun) {
      stop()
      return
    }
    if (scaleXAnimator?.isStarted == true) return
    val half = (cycleMillis / 2).coerceAtLeast(1)
    val interpolator = AccelerateDecelerateInterpolator()
    val x = ObjectAnimator.ofFloat(this, SCALE_X, 1f, 1.16f).apply {
      duration = half
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      this.interpolator = interpolator
    }
    val y = ObjectAnimator.ofFloat(this, SCALE_Y, 1f, 1.16f).apply {
      duration = half
      repeatCount = ValueAnimator.INFINITE
      repeatMode = ValueAnimator.REVERSE
      this.interpolator = interpolator
    }
    scaleXAnimator = x
    scaleYAnimator = y
    x.start()
    y.start()
  }

  private fun stop() {
    scaleXAnimator?.cancel()
    scaleYAnimator?.cancel()
    scaleXAnimator = null
    scaleYAnimator = null
    scaleX = 1f
    scaleY = 1f
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    sync()
  }

  override fun onDetachedFromWindow() {
    stop()
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    sync()
  }
}

class HybridNativePulseMark private constructor(
  private val overlay: PulseMarkView,
  override val nativeState: ViewState,
) : HybridNativePulseMarkSpec(), NativeView, ViewOperations by nativeState {
  override var animating: Boolean = false
    set(value) {
      field = value
      overlay.animating = value
    }
  override var cycleDuration: Double = 1.15
    set(value) {
      field = value
      overlay.cycleMillis = (value * 1000).toLong().coerceAtLeast(1)
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativePulseMarkSpec.Companion {
    override fun constructor(): HybridNativePulseMark {
      val overlay = PulseMarkView(AndroidHost.context)
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        fun axis(limit: Float, mode: Int): Float = if (mode == 0 || !limit.isFinite()) 0f else limit
        val measuredWidth = axis(width, widthMode)
        val measuredHeight = axis(height, heightMode)
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativePulseMark(overlay, ViewState(overlay, measure))
    }
  }
}
