package com.margelo.nitro.uikit

import android.content.Context
import android.content.res.ColorStateList
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import com.google.android.material.slider.Slider
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private class RangeSlider(context: Context) : Slider(context) {
  var cancelled = false
  var handlingTouch = false
    private set
  var adjust: ((Boolean) -> Unit)? = null

  override fun onTouchEvent(event: MotionEvent): Boolean {
    cancelled = event.actionMasked == MotionEvent.ACTION_CANCEL
    handlingTouch = event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)
    return try {
      super.onTouchEvent(event)
    } finally {
      handlingTouch = false
    }
  }

  override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
    if (isEnabled && adjust != null) {
      when (keyCode) {
        KeyEvent.KEYCODE_PLUS, KeyEvent.KEYCODE_EQUALS, KeyEvent.KEYCODE_DPAD_RIGHT -> {
          adjust?.invoke(keyCode != KeyEvent.KEYCODE_DPAD_RIGHT || layoutDirection != LAYOUT_DIRECTION_RTL)
          return true
        }
        KeyEvent.KEYCODE_MINUS, KeyEvent.KEYCODE_DPAD_LEFT -> {
          adjust?.invoke(keyCode == KeyEvent.KEYCODE_DPAD_LEFT && layoutDirection == LAYOUT_DIRECTION_RTL)
          return true
        }
      }
    }
    return super.onKeyDown(keyCode, event)
  }
}

class HybridNativeSlider private constructor(
  private val slider: RangeSlider,
  override val nativeState: ViewState,
) : HybridNativeSliderSpec(), NativeView, ViewOperations by nativeState {
  private var writing = false
  private var touching = false
  private var description = ""

  override var label: String = ""
    set(value) { field = value; slider.contentDescription = value }
  override var disabled: Boolean = false
    set(value) {
      field = value
      slider.isEnabled = !value
      if (value) finishTracking(false)
    }
  override var activeColor: Double = 255.0
    set(value) {
      field = value
      val color = selectionColor(value)
      slider.trackActiveTintList = ColorStateList.valueOf(color)
      if (thumbColor == null) updateThumb()
    }
  override var inactiveColor: Double = 2290649343.0
    set(value) { field = value; slider.trackInactiveTintList = ColorStateList.valueOf(selectionColor(value)) }
  override var thumbColor: Double? = null
    set(value) { field = value; updateThumb() }

  private fun updateThumb() {
    val color = selectionColor(thumbColor ?: activeColor)
    slider.thumbTintList = ColorStateList.valueOf(color)
    slider.haloTintList = ColorStateList.valueOf((color and 0x00ffffff) or 0x33000000)
  }
  override var onStart: Callback<() -> Unit>? = null
  override var onChange: Callback<(Double, Boolean) -> Unit>? = null
  override var onEnd: Callback<(Boolean) -> Unit>? = null
  override var onAdjust: Callback<(Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    slider.setLabelFormatter { description }
    slider.adjust = { increment -> runCatching { onAdjust?.callSync(increment) } }
    slider.addOnChangeListener { _, position, fromUser ->
      if (writing || !fromUser || disabled) return@addOnChangeListener
      runCatching { onChange?.callSync(position.toDouble(), slider.handlingTouch) }
    }
    slider.addOnSliderTouchListener(object : Slider.OnSliderTouchListener {
      override fun onStartTrackingTouch(slider: Slider) {
        // Material can send a second start for a tap before sending its stop.
        if (touching || disabled) return
        touching = true
        runCatching { onStart?.callSync() }
      }

      override fun onStopTrackingTouch(slider: Slider) {
        finishTracking(!this@HybridNativeSlider.slider.cancelled && !disabled)
      }
    })
  }

  private fun finishTracking(completed: Boolean) {
    if (!touching) return
    touching = false
    runCatching { onEnd?.callSync(completed) }
  }

  override fun setValue(position: Double, description: String) {
    val renderedPosition = position.toFloat().coerceIn(0f, 1f)
    this.description = description
    if (touching) return
    writing = true
    try {
      if (slider.value != renderedPosition) slider.value = renderedPosition
    } finally {
      writing = false
    }
  }

  companion object : HybridNativeSliderSpec.Companion {
    override fun constructor(): HybridNativeSlider {
      val slider = RangeSlider(selectionContext())
      selectionTapTarget(slider, width = 160)
      return HybridNativeSlider(slider, ViewState(slider, selectionMeasure(slider)))
    }
  }
}
