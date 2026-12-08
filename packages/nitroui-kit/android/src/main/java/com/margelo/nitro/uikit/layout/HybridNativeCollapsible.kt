package com.margelo.nitro.uikit

import android.transition.ChangeBounds
import android.transition.TransitionManager
import android.view.ViewGroup
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/**
 * React sets this region's height. When `expanded` changes, a delayed transition on the root view
 * captures every view's bounds before the renderer applies the new layout and animates the change.
 */
class HybridNativeCollapsible private constructor(
  private val view: NitroViewGroup,
  override val nativeState: ViewState,
) : HybridNativeCollapsibleSpec(), NativeView, ViewOperations by nativeState {
  override var expanded: Boolean = false
  override var duration: Double = 0.0
  private var appliedExpanded: Boolean? = null

  init {
    nativeState.bind(this)
    nativeState.clipsToBounds = true
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    val previous = appliedExpanded
    appliedExpanded = expanded
    if (previous == null || previous == expanded || duration <= 0.0 || !view.isAttachedToWindow) return
    val root = view.rootView as? ViewGroup ?: return
    TransitionManager.beginDelayedTransition(root, ChangeBounds().setDuration((duration * 1000).toLong()))
  }

  companion object : HybridNativeCollapsibleSpec.Companion {
    override fun constructor(): HybridNativeCollapsible {
      val view = NitroViewGroup(AndroidHost.context)
      return HybridNativeCollapsible(view, ViewState(view))
    }
  }
}
