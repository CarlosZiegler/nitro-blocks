package com.margelo.nitro.uikit

import android.content.res.ColorStateList
import android.view.ContextThemeWrapper
import androidx.core.view.ViewCompat
import com.google.android.material.R
import com.google.android.material.checkbox.MaterialCheckBox
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeCheckbox private constructor(
  private val checkbox: MaterialCheckBox,
  override val nativeState: ViewState,
) : HybridNativeCheckboxSpec(), NativeView, ViewOperations by nativeState {
  private var writing = false
  private val defaultTint = checkbox.buttonTintList

  override var label: String = ""
    set(value) { field = value; checkbox.contentDescription = value }
  override var hint: String? = null
  override var disabled: Boolean = false
    set(value) { field = value; checkbox.isEnabled = !value }
  override var activeColor: Double? = null
    set(value) { field = value; updateTint() }
  override var inactiveColor: Double? = null
    set(value) { field = value; updateTint() }
  override var symbolSize: Double = 23.0
  override var mixedLabel: String = ""
    set(value) { field = value; updateDescription() }
  override var onChange: Callback<() -> Unit>? = null

  init {
    nativeState.bind(this)
    selectionHint(checkbox) { hint }
    checkbox.addOnCheckedStateChangedListener { _, _ ->
      if (!writing && !disabled) runCatching { onChange?.callSync() }
    }
  }

  override fun setValue(value: String) {
    writing = true
    try {
      checkbox.checkedState = when (value) {
        "true" -> MaterialCheckBox.STATE_CHECKED
        "mixed" -> MaterialCheckBox.STATE_INDETERMINATE
        else -> MaterialCheckBox.STATE_UNCHECKED
      }
      updateTint()
      updateDescription()
    } finally {
      writing = false
    }
  }

  private fun updateDescription() {
    ViewCompat.setStateDescription(checkbox, mixedLabel.takeIf {
      it.isNotEmpty() && checkbox.checkedState == MaterialCheckBox.STATE_INDETERMINATE
    })
  }

  private fun updateTint() {
    val tint = when (checkbox.checkedState) {
      MaterialCheckBox.STATE_UNCHECKED -> inactiveColor
      else -> activeColor
    }
    checkbox.buttonTintList = tint?.let { ColorStateList.valueOf(selectionColor(it)) } ?: defaultTint
  }

  companion object : HybridNativeCheckboxSpec.Companion {
    override fun constructor(): HybridNativeCheckbox {
      val checkbox = MaterialCheckBox(selectionContext())
      selectionTapTarget(checkbox)
      return HybridNativeCheckbox(checkbox, ViewState(checkbox, selectionMeasure(checkbox)))
    }
  }
}

internal fun selectionContext() = ContextThemeWrapper(AndroidHost.context, R.style.Theme_Material3_DayNight_NoActionBar)

internal fun selectionColor(value: Double): Int {
  val rgba = value.toLong().toInt()
  return (rgba ushr 8) or (rgba shl 24)
}
