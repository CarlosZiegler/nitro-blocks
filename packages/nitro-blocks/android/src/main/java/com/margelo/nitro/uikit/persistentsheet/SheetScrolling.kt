package com.margelo.nitro.uikit

import android.graphics.Matrix
import android.view.View
import android.view.ViewGroup
import android.widget.ScrollView
import androidx.core.view.ScrollingView

/**
 * A vertical scroll container whose content is taller than it, like the `RecyclerView` of a
 * NitroUI `List` or a `ScrollView`.
 */
internal fun View.scrollsVertically(): Boolean =
  (this is ScrollingView || this is ScrollView) && (canScrollVertically(1) || canScrollVertically(-1))

/** The scroll container's vertical offset in pixels. */
internal fun View.verticalScrollOffset(): Int {
  val scrolling = this as? ScrollingView ?: return scrollY
  return scrolling.computeVerticalScrollOffset()
}

/** The first vertical scroll container below `root`, breadth first. */
internal fun firstVerticalScroll(root: ViewGroup): View? {
  val queue = ArrayDeque<View>()
  for (index in 0 until root.childCount) queue.add(root.getChildAt(index))
  while (queue.isNotEmpty()) {
    val view = queue.removeFirst()
    if (view.scrollsVertically()) return view
    if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
  }
  return null
}

/** The nearest vertical scroll container around `view`, stopping at `root`. */
internal fun enclosingVerticalScroll(view: View, root: View): View? {
  var current = view.parent as? View
  while (current != null && current !== root) {
    if (current.scrollsVertically()) return current
    current = current.parent as? View
  }
  return null
}

/**
 * The innermost vertical scroll container under a point in `root`'s coordinates, following the
 * same transformed bounds Android uses to dispatch a touch.
 */
internal fun verticalScrollAt(root: ViewGroup, x: Float, y: Float): View? {
  var found: View? = null
  var group: ViewGroup = root
  val point = FloatArray(2)
  val inverse = Matrix()
  var localX = x
  var localY = y
  while (true) {
    var next: View? = null
    for (index in group.childCount - 1 downTo 0) {
      val child = group.getChildAt(index)
      if (child.visibility != View.VISIBLE) continue
      point[0] = localX + group.scrollX - child.left
      point[1] = localY + group.scrollY - child.top
      if (!child.matrix.isIdentity && child.matrix.invert(inverse)) inverse.mapPoints(point)
      if (point[0] < 0 || point[1] < 0 || point[0] >= child.width || point[1] >= child.height) continue
      next = child
      break
    }
    val child = next ?: return found
    if (child.scrollsVertically()) found = child
    if (child !is ViewGroup) return found
    group = child
    localX = point[0]
    localY = point[1]
  }
}
