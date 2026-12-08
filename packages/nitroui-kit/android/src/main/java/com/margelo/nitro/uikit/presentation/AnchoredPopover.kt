package com.margelo.nitro.uikit

import android.graphics.Color
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.PopupWindow
import kotlin.math.roundToInt

internal fun anchoredPopover(
  anchor: View,
  content: View,
  frame: PresentationBounds,
  color: Double?,
  dark: Boolean,
  animate: Boolean,
  onDismiss: () -> Unit,
): PopupWindow {
  (content.parent as? ViewGroup)?.removeView(content)
  val backgroundColor = color?.toLong()?.toInt()?.let { (it ushr 8) or (it shl 24) }
    ?: if (dark) Color.DKGRAY else Color.WHITE
  return PopupWindow(content, frame.width, frame.height, true).apply {
    isOutsideTouchable = true
    if (!animate) animationStyle = 0
    setBackgroundDrawable(GradientDrawable().apply {
      setColor(backgroundColor)
      cornerRadius = 16f * anchor.resources.displayMetrics.density
    })
    setOnDismissListener(onDismiss)
    showAtLocation(anchor, Gravity.TOP or Gravity.LEFT, frame.left, frame.top)
  }
}

internal fun overlayBounds(anchor: View, placement: DialogPlacementInsets?): PresentationBounds {
  val root = anchor.rootView
  val screenLocation = IntArray(2).also(root::getLocationOnScreen)
  val windowLocation = IntArray(2).also(root::getLocationInWindow)
  val screenToWindowX = windowLocation[0] - screenLocation[0]
  val screenToWindowY = windowLocation[1] - screenLocation[1]
  val visible = Rect().also(root::getWindowVisibleDisplayFrame)
  val bounds = PresentationBounds(
    visible.left + screenToWindowX, visible.top + screenToWindowY,
    visible.right + screenToWindowX, visible.bottom + screenToWindowY,
  )
  if (placement == null) return bounds
  val density = root.resources.displayMetrics.density
  return bounds.intersect(PresentationBounds(
    windowLocation[0] + (placement.left * density).roundToInt(),
    windowLocation[1] + (placement.top * density).roundToInt(),
    windowLocation[0] + root.width - (placement.right * density).roundToInt(),
    windowLocation[1] + root.height - (placement.bottom * density).roundToInt(),
  ))
}
