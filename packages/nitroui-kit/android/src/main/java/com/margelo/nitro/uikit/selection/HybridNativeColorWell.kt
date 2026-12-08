package com.margelo.nitro.uikit

import android.view.View
import android.widget.FrameLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Minimal Android binding for NativeColorWellSpec. ColorPicker uses composed swatches on Android
 * because Android does not ship a system color well widget equivalent to iOS UIColorWell.
 */
class HybridNativeColorWell private constructor(
  private val container: FrameLayout,
  override val nativeState: ViewState,
) : HybridNativeColorWellSpec(), NativeView, ViewOperations by nativeState {
  override var label: String = ""
    set(value) { field = value; container.contentDescription = value }
  override var title: String? = null
  override var hint: String? = null
  override var disabled: Boolean = false
    set(value) { field = value; container.isEnabled = !value }
  override var supportsAlpha: Boolean = false
  override var onChange: Callback<(String) -> Unit>? = null

  init {
    nativeState.bind(this)
    selectionHint(container) { hint }
  }

  override fun setValue(hex: String) {
    container.contentDescription = if (label.isEmpty()) hex else "$label, $hex"
  }

  companion object : HybridNativeColorWellSpec.Companion {
    override fun constructor(): HybridNativeColorWell {
      val container = FrameLayout(selectionContext())
      container.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      return HybridNativeColorWell(container, ViewState(container, selectionMeasure(container)))
    }
  }
}
