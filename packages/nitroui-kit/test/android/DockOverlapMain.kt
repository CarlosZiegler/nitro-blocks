package com.margelo.nitro.uikit

fun main() {
  check(dockOccluded(101.25f, 100f, 1f))
  check(!dockOccluded(101f, 100f, 1f))
  check(!dockOccluded(100.75f, 100f, 1f))
  check(frameworkScrollRange(500, 8, 8) == 516)
  println("dock overlap ok")
}
