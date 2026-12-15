package com.margelo.nitro.uikit

internal data class PresentationBounds(val left: Int, val top: Int, val right: Int, val bottom: Int) {
  val width get() = (right - left).coerceAtLeast(0)
  val height get() = (bottom - top).coerceAtLeast(0)

  fun intersect(other: PresentationBounds) = PresentationBounds(
    maxOf(left, other.left), maxOf(top, other.top),
    minOf(right, other.right), minOf(bottom, other.bottom),
  )
}

internal fun popoverBounds(
  region: PresentationBounds,
  anchor: PresentationBounds,
  width: Int,
  height: Int,
  arrow: PopoverArrow,
  mayFlip: Boolean,
): PresentationBounds {
  val w = width.coerceIn(0, region.width)
  val h = height.coerceIn(0, region.height)
  if (w == 0 || h == 0) return PresentationBounds(region.left, region.top, region.left, region.top)
  val centerX = anchor.left + (anchor.width - w) / 2
  val centerY = anchor.top + (anchor.height - h) / 2
  val beforeX = anchor.left - w
  val afterX = anchor.right
  val beforeY = anchor.top - h
  val afterY = anchor.bottom
  val fitsBeforeX = beforeX >= region.left && anchor.left <= region.right
  val fitsAfterX = afterX >= region.left && afterX + w <= region.right
  val fitsBeforeY = beforeY >= region.top && anchor.top <= region.bottom
  val fitsAfterY = afterY >= region.top && afterY + h <= region.bottom
  val x = when (arrow) {
    PopoverArrow.LEFT -> if (mayFlip && !fitsAfterX && fitsBeforeX) beforeX else afterX
    PopoverArrow.RIGHT -> if (mayFlip && !fitsBeforeX && fitsAfterX) afterX else beforeX
    else -> centerX
  }.coerceIn(region.left, region.right - w)
  val y = when (arrow) {
    PopoverArrow.LEFT, PopoverArrow.RIGHT -> centerY
    PopoverArrow.DOWN -> if (mayFlip && !fitsBeforeY && fitsAfterY) afterY else beforeY
    PopoverArrow.UP -> if (mayFlip && !fitsAfterY && fitsBeforeY) beforeY else afterY
    PopoverArrow.ANY -> if (fitsAfterY || (mayFlip && !fitsBeforeY && afterY < region.top)) afterY else beforeY
  }.coerceIn(region.top, region.bottom - h)
  return PresentationBounds(x, y, x + w, y + h)
}
