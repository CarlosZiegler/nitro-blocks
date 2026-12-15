package com.margelo.nitro.uikit

// Stand-in for the generated Nitro enum, whose annotations require Android dependencies.
internal enum class PopoverArrow { ANY, UP, DOWN, LEFT, RIGHT }

fun main() {
  val window = PresentationBounds(0, 0, 800, 720)
  val leftPane = PresentationBounds(0, 0, 300, 720)
  val rightPane = PresentationBounds(320, 0, 800, 720)
  val leftAnchor = PresentationBounds(262, 160, 290, 200)
  val rightAnchor = PresentationBounds(326, 160, 354, 200)

  // Near either edge of the hinge, flip an arrow that would place the popup on the other side.
  check(popoverBounds(leftPane, leftAnchor, 180, 90, PopoverArrow.LEFT, true) ==
    PresentationBounds(82, 135, 262, 225))
  check(popoverBounds(rightPane, rightAnchor, 180, 90, PopoverArrow.RIGHT, true) ==
    PresentationBounds(354, 135, 534, 225))

  // Centered anchors near the crease clamp on both sides. An explicitly selected pane also
  // constrains a popup opened from the opposite side.
  check(popoverBounds(leftPane, leftAnchor, 180, 90, PopoverArrow.ANY, true).right == 300)
  check(popoverBounds(rightPane, rightAnchor, 180, 90, PopoverArrow.ANY, true).left == 320)
  check(popoverBounds(leftPane, rightAnchor, 180, 90, PopoverArrow.ANY, true).right == 300)

  val visible = PresentationBounds(16, 24, 800, 450)
  val tabletop = PresentationBounds(0, 380, 800, 720)
  val region = window.intersect(tabletop).intersect(visible)
  check(region == PresentationBounds(16, 380, 800, 450))
  check(popoverBounds(region, rightAnchor, 900, 200, PopoverArrow.ANY, true) == region)
  println("Popover placement passed for both hinge edges, explicit panes, and keyboard insets")
}
