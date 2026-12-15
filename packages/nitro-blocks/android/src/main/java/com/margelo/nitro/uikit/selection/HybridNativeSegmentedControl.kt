package com.margelo.nitro.uikit

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.view.View
import android.widget.LinearLayout
import androidx.core.graphics.ColorUtils
import com.google.android.material.button.MaterialButton
import com.google.android.material.button.MaterialButtonToggleGroup
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

class HybridNativeSegmentedControl private constructor(
  private val group: MaterialButtonToggleGroup,
  override val nativeState: ViewState,
) : HybridNativeSegmentedControlSpec(), NativeView, ViewOperations by nativeState {
  private val buttons = linkedMapOf<String, MaterialButton>()
  private var writing = false
  private var selection: String? = null
  private var defaultTypeface: Typeface? = null

  override var label: String = ""
    set(value) { field = value; group.contentDescription = value }
  override var disabled: Boolean = false
    set(value) { field = value; updateEnabled() }
  override var segments: Array<NativeSegment> = emptyArray()
    set(value) {
      if (field.contentEquals(value)) return
      field = value
      rebuild()
    }
  override var textColor: Double = 255.0
    set(value) { field = value; updateStyle() }
  override var selectedColor: Double = 4294967295.0
    set(value) { field = value; updateStyle() }
  override var fontSize: Double = 15.0
    set(value) { field = value; updateStyle() }
  override var fontAsset: String? = null
    set(value) { field = value; updateStyle() }
  override var fontWeight: String? = null
    set(value) { field = value; updateStyle() }
  override var onSelect: Callback<(String) -> Unit>? = null

  init {
    nativeState.bind(this)
    group.isSingleSelection = true
    group.isSelectionRequired = true
    group.addOnButtonCheckedListener { _, id, checked ->
      if (writing || disabled || !checked) return@addOnButtonCheckedListener
      val key = buttons.entries.firstOrNull { it.value.id == id }?.key ?: return@addOnButtonCheckedListener
      runCatching { onSelect?.callSync(key) }
    }
  }

  override fun setValue(value: String?) {
    selection = value
    writing = true
    try {
      val button = buttons[value]
      if (button == null) group.clearChecked() else group.check(button.id)
    } finally {
      writing = false
    }
  }

  private fun updateEnabled() {
    for (segment in segments) {
      buttons[segment.key]?.isEnabled = !disabled && !segment.disabled
    }
  }

  private fun updateStyle() {
    val tint = selectionColor(textColor)
    val selected = selectionColor(selectedColor)
    // Outlined Material buttons have no track behind them. When the selected pill is near-white
    // (the default in light mode), tint unselected segments so the active segment stands out.
    val unselected = if (Color.alpha(selected) > 200 && ColorUtils.calculateLuminance(selected) > 0.88) {
      Color.rgb(232, 234, 240)
    } else {
      Color.TRANSPARENT
    }
    val color = ColorStateList(
      arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()),
      intArrayOf(selected, unselected),
    )
    for (segment in segments) {
      val button = buttons[segment.key] ?: continue
      button.setTextColor(selectionEnabledTint(tint))
      button.iconTint = selectionEnabledTint(segment.iconColor?.let(::selectionColor) ?: tint)
      button.backgroundTintList = color
      button.textSize = fontSize.toFloat()
      button.typeface = if (fontAsset != null || fontWeight != null) {
        themeTypeface(button.context, fontAsset, fontWeight)
      } else {
        defaultTypeface
      }
    }
    nativeState.layoutNode.markDirty()
  }

  private fun rebuild() {
    writing = true
    try {
      group.removeAllViews()
      buttons.clear()
      for (segment in segments) {
        val button = MaterialButton(group.context, null, com.google.android.material.R.attr.materialButtonOutlinedStyle)
        if (defaultTypeface == null) defaultTypeface = button.typeface
        button.id = View.generateViewId()
        button.isAllCaps = false
        button.maxLines = 1
        val drawable = segment.androidDrawable?.let { name ->
          group.resources.getIdentifier(name, "drawable", group.context.packageName)
            .takeIf { it != 0 } ?: group.resources.getIdentifier(name, "drawable", "android")
        } ?: 0
        if (drawable == 0) {
          button.text = segment.label
        } else {
          button.setIconResource(drawable)
          button.iconGravity = MaterialButton.ICON_GRAVITY_TEXT_START
          button.iconPadding = 0
          segment.iconSize?.let { button.iconSize = (it * group.resources.displayMetrics.density).roundToInt() }
          button.contentDescription = segment.label
        }
        buttons[segment.key] = button
        group.addView(button, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f))
      }
    } finally {
      writing = false
    }
    updateEnabled()
    updateStyle()
    setValue(selection)
  }

  companion object : HybridNativeSegmentedControlSpec.Companion {
    override fun constructor(): HybridNativeSegmentedControl {
      val group = MaterialButtonToggleGroup(selectionContext())
      selectionTapTarget(group)
      return HybridNativeSegmentedControl(group, ViewState(group, selectionMeasure(group)))
    }
  }
}
