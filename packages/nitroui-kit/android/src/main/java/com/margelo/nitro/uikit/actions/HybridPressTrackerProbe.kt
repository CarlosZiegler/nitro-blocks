package com.margelo.nitro.uikit

/** The press tracker probe is specific to UIKit. */
class HybridPressTrackerProbe : HybridPressTrackerProbeSpec() {
  override fun step(target: HybridNativePressableSpec, phase: String, x: Double, y: Double): Boolean = false

  override fun tapSemantics(label: String): String = "unavailable"

  override fun pressLookSemantics(label: String, phase: String): String = "unavailable"

  companion object : HybridPressTrackerProbeSpec.Companion {
    override fun constructor(): HybridPressTrackerProbe = HybridPressTrackerProbe()
  }
}
