package com.margelo.nitro.uikit

import android.view.View
import android.widget.FrameLayout
import com.margelo.nitro.core.Callback
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * Minimal Android binding for NativeStepperSpec. On Android, Stepper.Control renders a composed
 * minus/plus button pair directly in JS using the same primitive model.
 */
class HybridNativeStepper private constructor(
  private val container: FrameLayout,
  override val nativeState: ViewState,
) : HybridNativeStepperSpec(), NativeView, ViewOperations by nativeState {
  override var label: String = ""
    set(value) { field = value; container.contentDescription = value }
  override var hint: String? = null
  override var disabled: Boolean = false
    set(value) { field = value; container.isEnabled = !value }
  override var minimumValue: Double = 0.0
  override var maximumValue: Double = 100.0
  override var stepValue: Double = 1.0
  override var wraps: Boolean = false
  override var tintColor: Double? = null
  override var onChange: Callback<(Boolean) -> Unit>? = null
  override var onAdjust: Callback<(Boolean) -> Unit>? = null

  init {
    nativeState.bind(this)
    selectionHint(container) { hint }
  }

  override fun setValue(value: Double, description: String) {
    container.contentDescription = if (label.isEmpty()) description else "$label, $description"
  }

  companion object : HybridNativeStepperSpec.Companion {
    override fun constructor(): HybridNativeStepper {
      val container = FrameLayout(selectionContext())
      selectionTapTarget(container, width = 94)
      container.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
      return HybridNativeStepper(container, ViewState(container, selectionMeasure(container)))
    }
  }
}
