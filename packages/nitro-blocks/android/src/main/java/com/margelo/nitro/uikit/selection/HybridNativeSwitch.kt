package com.margelo.nitro.uikit

import android.content.res.ColorStateList
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import androidx.core.graphics.ColorUtils
import com.google.android.material.materialswitch.MaterialSwitch
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeSwitch private constructor(
  private val control: MaterialSwitch,
  private val container: FrameLayout,
  override val nativeState: ViewState,
) : HybridNativeSwitchSpec(), NativeView, ViewOperations by nativeState {
  private var writing = false
  private val defaultTrackTint = control.trackTintList
  private val defaultThumbTint = control.thumbTintList

  override var label: String = ""
    set(value) { field = value; control.contentDescription = value }
  override var hint: String? = null
  override var disabled: Boolean = false
    set(value) { field = value; control.isEnabled = !value; container.isEnabled = !value }
  override var activeColor: Double? = null
    set(value) { field = value; updateTrack(); updateThumb() }
  override var inactiveColor: Double? = null
    set(value) { field = value; updateTrack(); updateThumb() }
  override var thumbColor: Double? = null
    set(value) { field = value; updateThumb() }
  /** False when the system or the app reduces motion. */
  override var animated: Boolean = true
  override var onChange: Callback<(Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    selectionHint(control) { hint }
    container.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    container.setOnClickListener { if (!disabled) control.performClick() }
    control.setOnCheckedChangeListener { _, checked ->
      if (!writing && !disabled) runCatching { onChange?.callSync(checked) }
    }
  }

  override fun setValue(value: Boolean) {
    writing = true
    try {
      control.isChecked = value
      // Reduced motion moves the thumb without the slide.
      if (!animated) control.jumpDrawablesToCurrentState()
    } finally {
      writing = false
    }
  }

  private fun updateTrack() {
    if (activeColor == null && inactiveColor == null) {
      control.trackTintList = defaultTrackTint
      return
    }
    val checked = android.R.attr.state_checked
    val enabled = android.R.attr.state_enabled
    val states = arrayOf(
      intArrayOf(-enabled, checked),
      intArrayOf(-enabled),
      intArrayOf(enabled, checked),
      intArrayOf(enabled),
    )
    val widgetStates = arrayOf(intArrayOf(checked), intArrayOf(), intArrayOf(enabled, checked), intArrayOf(enabled))
    fun tint(index: Int, override: Double? = null): Int = override?.let(::selectionColor)
      ?: defaultTrackTint?.getColorForState(widgetStates[index], defaultTrackTint.defaultColor)
      ?: Color.TRANSPARENT
    control.trackTintList = ColorStateList(states, intArrayOf(
      tint(0), tint(1), tint(2, activeColor), tint(3, inactiveColor),
    ))
  }

  private fun updateThumb() {
    val explicit = thumbColor
    if (explicit != null) {
      control.thumbTintList = ColorStateList.valueOf(selectionColor(explicit))
      return
    }
    val active = activeColor?.let(::selectionColor)
    if (active == null) {
      control.thumbTintList = defaultThumbTint
      return
    }
    // Avoid Material 3's default purple onPrimary thumb in dark mode; contrast against the active track.
    val checkedThumb = if (ColorUtils.calculateLuminance(active) > 0.45) Color.rgb(11, 18, 32) else Color.WHITE
    val uncheckedThumb = defaultThumbTint?.getColorForState(
      intArrayOf(android.R.attr.state_enabled),
      defaultThumbTint.defaultColor,
    ) ?: Color.rgb(120, 123, 134)
    val disabledChecked = defaultThumbTint?.getColorForState(
      intArrayOf(-android.R.attr.state_enabled, android.R.attr.state_checked),
      checkedThumb,
    ) ?: checkedThumb
    val disabledUnchecked = defaultThumbTint?.getColorForState(
      intArrayOf(-android.R.attr.state_enabled),
      uncheckedThumb,
    ) ?: uncheckedThumb
    val checked = android.R.attr.state_checked
    val enabled = android.R.attr.state_enabled
    control.thumbTintList = ColorStateList(
      arrayOf(
        intArrayOf(-enabled, checked),
        intArrayOf(-enabled),
        intArrayOf(enabled, checked),
        intArrayOf(enabled),
      ),
      intArrayOf(disabledChecked, disabledUnchecked, checkedThumb, uncheckedThumb),
    )
  }

  companion object : HybridNativeSwitchSpec.Companion {
    override fun constructor(): HybridNativeSwitch {
      val control = MaterialSwitch(selectionContext())
      val container = FrameLayout(control.context)
      container.addView(control, FrameLayout.LayoutParams(
        FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.MATCH_PARENT, Gravity.CENTER,
      ))
      selectionTapTarget(container)
      return HybridNativeSwitch(control, container, ViewState(container, selectionMeasure(container)))
    }
  }
}
