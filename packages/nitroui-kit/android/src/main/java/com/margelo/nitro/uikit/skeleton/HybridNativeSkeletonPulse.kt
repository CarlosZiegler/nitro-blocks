package com.margelo.nitro.uikit

import android.animation.ValueAnimator
import android.content.Context
import android.view.animation.AccelerateDecelerateInterpolator
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** One opacity breath. Stopping the animator restores alpha 1, including when motion is reduced. */
private class SkeletonPulseGroup(context: Context) : NitroViewGroup(context) {
  private val animator = ValueAnimator.ofFloat(1f, 0.55f).apply {
    duration = 575
    repeatCount = ValueAnimator.INFINITE
    repeatMode = ValueAnimator.REVERSE
    interpolator = AccelerateDecelerateInterpolator()
    addUpdateListener { alpha = it.animatedValue as Float }
  }

  var cycleMillis: Long = 1150
    set(value) {
      val next = (value / 2).coerceAtLeast(1)
      if (animator.duration == next) return
      animator.duration = next
    }
  var animating = false
    set(value) {
      field = value
      sync()
    }

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  private fun sync() {
    val running = animating && isAttachedToWindow
    if (running) {
      if (!animator.isStarted) animator.start()
    } else if (animator.isStarted) {
      animator.cancel()
      alpha = 1f
    } else {
      alpha = 1f
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    sync()
  }

  override fun onDetachedFromWindow() {
    animator.cancel()
    alpha = 1f
    super.onDetachedFromWindow()
  }
}

class HybridNativeSkeletonPulse private constructor(
  private val group: SkeletonPulseGroup,
  override val nativeState: ViewState,
) : HybridNativeSkeletonPulseSpec(), NativeView, ViewOperations by nativeState {
  override var animating: Boolean = false
    set(value) {
      field = value
      group.animating = value
    }
  override var cycleDuration: Double = 1.15
    set(value) {
      field = value
      group.cycleMillis = (value * 1000).toLong().coerceAtLeast(1)
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeSkeletonPulseSpec.Companion {
    override fun constructor(): HybridNativeSkeletonPulse {
      val group = SkeletonPulseGroup(AndroidHost.context)
      return HybridNativeSkeletonPulse(group, ViewState(group))
    }
  }
}
