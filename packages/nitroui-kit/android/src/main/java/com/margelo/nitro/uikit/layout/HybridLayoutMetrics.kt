package com.margelo.nitro.uikit

import com.margelo.nitro.renderer.AndroidHost

class HybridLayoutMetrics : HybridLayoutMetricsSpec() {
  /** NitroUI lays out in density-independent pixels, so one device pixel is 1/density of a unit. */
  override val hairline: Double
    get() = 1.0 / AndroidHost.context.resources.displayMetrics.density.toDouble()

  companion object : HybridLayoutMetricsSpec.Companion {
    override fun constructor() = HybridLayoutMetrics()
  }
}
