package com.margelo.nitro.uikit

import android.content.Context
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

/** The auto-skeleton walk recognizes this class and skips the subtree. It does not use the view tag. */
internal class SkeletonIgnoreGroup(context: Context) : NitroViewGroup(context)

class HybridNativeSkeletonIgnore private constructor(
  override val nativeState: ViewState,
) : HybridNativeSkeletonIgnoreSpec(), NativeView, ViewOperations by nativeState {
  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeSkeletonIgnoreSpec.Companion {
    override fun constructor(): HybridNativeSkeletonIgnore {
      val group = SkeletonIgnoreGroup(AndroidHost.context)
      return HybridNativeSkeletonIgnore(ViewState(group))
    }
  }
}
