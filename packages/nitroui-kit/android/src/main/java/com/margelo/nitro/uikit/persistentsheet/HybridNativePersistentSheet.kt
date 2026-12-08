package com.margelo.nitro.uikit

import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

class HybridNativePersistentSheet private constructor(
  internal val panel: PersistentSheetLayout,
  override val nativeState: ViewState,
) : HybridNativePersistentSheetSpec(), NativeView, ViewOperations by nativeState {
  override var detents: Array<PersistentSheetDetent> = emptyArray()
    set(value) {
      field = value
      panel.detents = value.toList()
    }
  override var springResponse: Double = 0.3
    set(value) {
      field = value
      panel.springResponse = value.toFloat()
    }
  override var springDamping: Double = 0.86
    set(value) {
      field = value
      panel.springDamping = value.toFloat()
    }
  override var reduceMotion: Boolean = false
    set(value) {
      field = value
      panel.reduceMotion = value
    }
  override var dragEnabled: Boolean = true
    set(value) {
      field = value
      panel.dragEnabled = value
    }
  override var expandOnKeyboard: Boolean = true
    set(value) {
      field = value
      panel.expandOnKeyboard = value
    }
  override var label: String = ""
    set(value) {
      field = value
      panel.label = value
    }
  override var onSnap: Callback<(index: Double, reason: String) -> Unit>? = null
    set(value) {
      field = value
      panel.onSnap = value?.let { callback -> { index: Int, reason: SheetReason -> callback.callOnUI(index.toDouble(), reason.value) } }
    }
  override var onPosition: Callback<(height: Double, progress: Double) -> Unit>? = null
    set(value) {
      field = value
      panel.onPosition = value?.let { callback -> { height: Double, progress: Double -> callback.callOnUI(height, progress) } }
    }

  init {
    nativeState.bind(this)
  }

  override fun snapTo(index: Double, animated: Boolean) {
    if (index.isFinite()) panel.snapTo(index.roundToInt(), animated)
  }

  companion object : HybridNativePersistentSheetSpec.Companion {
    override fun constructor(): HybridNativePersistentSheet {
      val panel = PersistentSheetLayout(AndroidHost.context)
      return HybridNativePersistentSheet(panel, ViewState(panel))
    }
  }
}
