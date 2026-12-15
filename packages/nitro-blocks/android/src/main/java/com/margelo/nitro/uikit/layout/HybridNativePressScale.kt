package com.margelo.nitro.uikit

import android.content.Context
import android.view.MotionEvent
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** Scales while its enabled, clickable child is touched; a cancelled touch releases it. */
private class PressScaleGroup(context: Context) : NitroViewGroup(context) {
  var pressedScale = 1f
  var pressInMillis = 80L
  var releaseMillis = 300L
  var releaseDampingRatio = 0.86f
  /** False (reduced motion) keeps full size and ends a running spring at rest. */
  var animated = true
    set(value) {
      if (field == value) return
      field = value
      if (!value) {
        animate().cancel()
        scaleX = 1f
        scaleY = 1f
      }
    }
  private var pressed = false

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        val child = if (childCount > 0) getChildAt(0) else null
        if (child != null && child.isEnabled && child.isClickable) updatePressScale(true)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> updatePressScale(false)
    }
    return super.dispatchTouchEvent(event)
  }

  private fun updatePressScale(next: Boolean) {
    if (next == pressed) return
    pressed = next
    val scale = if (next && animated) pressedScale else 1f
    animate().cancel()
    if (!animated || pressedScale == 1f) {
      scaleX = scale
      scaleY = scale
      return
    }
    // A slightly springy release only when the theme's spring is underdamped.
    val release = if (releaseDampingRatio < 1f) OvershootInterpolator(1f - releaseDampingRatio) else DecelerateInterpolator()
    animate().scaleX(scale).scaleY(scale)
      .setDuration(if (next) pressInMillis else releaseMillis)
      .setInterpolator(if (next) DecelerateInterpolator() else release)
      .start()
  }
}

class HybridNativePressScale private constructor(
  private val view: PressScaleGroup,
  override val nativeState: ViewState,
) : HybridNativePressScaleSpec(), NativeView, ViewOperations by nativeState {
  override var pressedScale: Double = 1.0
    set(value) { field = value; view.pressedScale = value.toFloat() }
  override var animated: Boolean = true
    set(value) { field = value; view.animated = value }
  override var pressInDuration: Double = 0.08
    set(value) { field = value; view.pressInMillis = (value * 1000).toLong() }
  override var releaseDuration: Double = 0.3
    set(value) { field = value; view.releaseMillis = (value * 1000).toLong() }
  override var releaseDampingRatio: Double = 0.86
    set(value) { field = value; view.releaseDampingRatio = value.toFloat() }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativePressScaleSpec.Companion {
    override fun constructor(): HybridNativePressScale {
      val view = PressScaleGroup(AndroidHost.context)
      return HybridNativePressScale(view, ViewState(view))
    }
  }
}
