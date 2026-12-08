package com.margelo.nitro.uikit

import com.margelo.nitro.core.Callback

/** Android text sizes are in sp, which already follow the font scale, so the theme scales by 1. */
class HybridTextScale : HybridTextScaleSpec() {
  override fun factor(textStyle: String): Double = 1.0

  override fun observe(onChange: Callback<() -> Unit>): Callback<() -> Unit> = Callback.native {}

  companion object : HybridTextScaleSpec.Companion {
    override fun constructor() = HybridTextScale()
  }
}
