package com.margelo.nitro.uikit

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity
import android.view.View
import android.widget.RadioGroup
import com.google.android.material.radiobutton.MaterialRadioButton
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

class HybridNativeRadioGroup private constructor(
  private val group: RadioGroup,
  override val nativeState: ViewState,
) : HybridNativeRadioGroupSpec(), NativeView, ViewOperations by nativeState {
  private data class Row(
    val button: MaterialRadioButton,
    val background: Drawable?,
    val typeface: Typeface?,
  )

  private val rows = linkedMapOf<String, Row>()
  private var writing = false
  private var selection: String? = null

  override var label: String = ""
    set(value) { field = value; group.contentDescription = value }
  override var hint: String? = null
  override var disabled: Boolean = false
    set(value) { field = value; updateEnabled() }
  override var horizontal: Boolean = false
    set(value) {
      if (field == value) return
      field = value
      group.orientation = if (value) RadioGroup.HORIZONTAL else RadioGroup.VERTICAL
      rebuild()
    }
  override var options: Array<RadioChoice> = emptyArray()
    set(value) {
      if (field.contentEquals(value)) return
      val sameOrder = field.size == value.size && field.indices.all { field[it].key == value[it].key }
      field = value
      if (sameOrder) updateAppearance() else rebuild()
    }
  override var onSelect: Callback<(String) -> Unit>? = null

  init {
    nativeState.bind(this)
    selectionHint(group) { hint }
  }

  override fun setValue(value: String?) {
    selection = value
    writing = true
    try {
      val id = rows[value]?.button?.id ?: View.NO_ID
      if (group.checkedRadioButtonId != id) group.check(id)
    } finally {
      writing = false
    }
  }

  private fun updateEnabled() {
    for (choice in options) {
      val button = rows[choice.key]?.button ?: continue
      button.isEnabled = !disabled && !choice.disabled
      button.alpha = (choice.opacity ?: 1.0).toFloat() * if (button.isEnabled) 1f else 0.55f
    }
  }

  private fun rebuild() {
    writing = true
    try {
      group.removeAllViews()
      rows.clear()
      for (choice in options) {
        val button = MaterialRadioButton(group.context)
        button.id = View.generateViewId()
        button.gravity = Gravity.CENTER_VERTICAL or Gravity.START
        button.setSingleLine(false)
        val key = choice.key
        button.setOnClickListener {
          if (!writing && button.isEnabled) runCatching { onSelect?.callSync(key) }
        }
        rows[key] = Row(button, button.background, button.typeface)
        val params = if (horizontal) RadioGroup.LayoutParams(0, RadioGroup.LayoutParams.WRAP_CONTENT, 1f)
          else RadioGroup.LayoutParams(RadioGroup.LayoutParams.MATCH_PARENT, RadioGroup.LayoutParams.WRAP_CONTENT)
        group.addView(button, params)
      }
    } finally {
      writing = false
    }
    setValue(selection)
    updateAppearance()
  }

  private fun updateAppearance() {
    val density = group.resources.displayMetrics.density
    for (choice in options) {
      val row = rows[choice.key] ?: continue
      val button = row.button
      button.text = choice.label
      button.textSize = choice.fontSize.toFloat()
      button.typeface = if (choice.fontAsset != null || choice.fontWeight != null) {
        themeTypeface(button.context, choice.fontAsset, choice.fontWeight)
      } else {
        row.typeface
      }
      button.setTextColor(selectionColor(choice.textColor))
      button.buttonTintList = ColorStateList.valueOf(selectionColor(choice.indicatorColor))
      button.minHeight = (choice.targetSize * density).roundToInt()
      button.background = if (choice.background != null || choice.borderColor != null || choice.cornerRadius != null) {
        val surface = GradientDrawable().apply {
          setColor(choice.background?.let(::selectionColor) ?: Color.TRANSPARENT)
          cornerRadius = (choice.cornerRadius ?: 0.0).toFloat() * density
          val borderWidth = choice.borderWidth ?: if (choice.borderColor == null) 0.0 else 1.0
          setStroke((borderWidth * density).roundToInt(), choice.borderColor?.let(::selectionColor) ?: Color.TRANSPARENT)
        }
        row.background?.let { LayerDrawable(arrayOf(surface, it)) } ?: surface
      } else {
        row.background
      }
    }
    updateEnabled()
    nativeState.layoutNode.markDirty()
  }

  companion object : HybridNativeRadioGroupSpec.Companion {
    override fun constructor(): HybridNativeRadioGroup {
      val group = RadioGroup(selectionContext())
      return HybridNativeRadioGroup(group, ViewState(group, selectionMeasure(group)))
    }
  }
}
