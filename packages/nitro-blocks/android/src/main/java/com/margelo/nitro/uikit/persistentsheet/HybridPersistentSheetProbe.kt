package com.margelo.nitro.uikit

import android.content.pm.ApplicationInfo
import android.graphics.Matrix
import android.view.View
import android.view.ViewGroup
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import com.margelo.nitro.renderer.AndroidHost
import kotlin.math.roundToInt

/**
 * Test support for mounted sheets, driving the same entry points as a finger, TalkBack and the
 * keyboard. Values cross in dp. Debuggable builds only: a release build reads nothing.
 */
class HybridPersistentSheetProbe : HybridPersistentSheetProbeSpec() {
  override fun sample(label: String): PersistentSheetSample? {
    val sheet = sheet(label) ?: return null
    return PersistentSheetSample((sheet.visibleHeight / sheet.density).toDouble(), sheet.index.toDouble(), sheet.isMoving)
  }

  override fun drag(label: String, offsets: DoubleArray, velocity: Double, fromList: Boolean): Boolean {
    val sheet = sheet(label) ?: return false
    val density = sheet.density
    val scroll = if (fromList) firstVerticalScroll(sheet) ?: return false else null
    sheet.beginDrag(scroll)
    var previous = 0f
    for (offset in offsets) {
      val travel = offset.toFloat() * density
      if (scroll == null) {
        sheet.moveDrag(travel)
      } else {
        // As in nested scrolling: the sheet takes its share first and the list scrolls the rest.
        val delta = travel - previous
        val rest = delta - sheet.dragBy(delta)
        scroll.scrollBy(0, (-rest).roundToInt())
      }
      previous = travel
    }
    sheet.endDrag(-velocity.toFloat() * density)
    return true
  }

  override fun listOffset(label: String): Double {
    val sheet = sheet(label) ?: return 0.0
    val scroll = firstVerticalScroll(sheet) ?: return 0.0
    return (scroll.verticalScrollOffset() / sheet.density).toDouble()
  }

  override fun setListOffset(label: String, offset: Double) {
    val sheet = sheet(label) ?: return
    val scroll = firstVerticalScroll(sheet) ?: return
    scroll.scrollBy(0, (offset * sheet.density).roundToInt() - scroll.verticalScrollOffset())
  }

  override fun follower(label: String, effect: String): SheetFollowerSample? {
    val sheet = sheet(label) ?: return null
    val follower = follower(sheet, effect) ?: return null
    return SheetFollowerSample(
      (follower.translationY / sheet.density).toDouble(),
      follower.alpha.toDouble(),
      follower.interactive,
    )
  }

  override fun passesThrough(label: String, above: Double): Boolean {
    val sheet = sheet(label) ?: return false
    val location = IntArray(2)
    sheet.getLocationInWindow(location)
    val x = location[0] + sheet.width / 2f
    val y = location[1] - above.toFloat() * sheet.density
    val hit = touchTarget(sheet.rootView, x, y) ?: return false
    return !isInside(hit, sheet)
  }

  override fun escape(label: String): Boolean = sheet(label)?.performEscape() ?: false

  override fun adjustHandle(label: String, action: String): Boolean {
    val sheet = sheet(label) ?: return false
    val handle = first(sheet.rootView) { it is SheetHandleLayout && it.sheet === sheet } ?: return false
    val id = when (action) {
      "increment" -> AccessibilityActionCompat.ACTION_SCROLL_FORWARD.id
      "decrement" -> AccessibilityActionCompat.ACTION_SCROLL_BACKWARD.id
      "activate" -> AccessibilityActionCompat.ACTION_CLICK.id
      else -> return false
    }
    val before = sheet.index
    handle.performAccessibilityAction(id, null)
    return sheet.index != before
  }

  override fun tapScrim(label: String): Boolean {
    val sheet = sheet(label) ?: return false
    val scrim = follower(sheet, SheetFollowerEffect.SCRIM.stringValue) ?: return false
    return scrim.interactive && scrim.performClick()
  }

  private fun sheet(label: String): PersistentSheetLayout? {
    val activity = runCatching { AndroidHost.activity }.getOrNull() ?: return null
    if (activity.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return null
    val root = activity.window?.decorView ?: return null
    return first(root) { it is PersistentSheetLayout && it.label == label } as? PersistentSheetLayout
  }

  private fun follower(sheet: PersistentSheetLayout, effect: String): SheetFollowerLayout? =
    first(sheet.rootView) {
      it is SheetFollowerLayout && it.sheet === sheet && it.effect.stringValue == effect
    } as? SheetFollowerLayout

  private fun first(root: View, matches: (View) -> Boolean): View? {
    val queue = ArrayDeque<View>()
    queue.add(root)
    while (queue.isNotEmpty()) {
      val view = queue.removeFirst()
      if (matches(view)) return view
      if (view is ViewGroup) for (index in 0 until view.childCount) queue.add(view.getChildAt(index))
    }
    return null
  }

  /**
   * The deepest view a touch at this point of `view` would be offered to, following Android's
   * dispatch: transformed bounds, front to back, skipping hidden views and faded-out followers.
   */
  private fun touchTarget(view: View, x: Float, y: Float): View? {
    if (view.visibility != View.VISIBLE || x < 0 || y < 0 || x >= view.width || y >= view.height) return null
    if (view is SheetFollowerLayout && !view.interactive) return null
    if (view is ViewGroup) {
      val point = FloatArray(2)
      val inverse = Matrix()
      for (index in view.childCount - 1 downTo 0) {
        val child = view.getChildAt(index)
        point[0] = x + view.scrollX - child.left
        point[1] = y + view.scrollY - child.top
        if (!child.matrix.isIdentity && child.matrix.invert(inverse)) inverse.mapPoints(point)
        touchTarget(child, point[0], point[1])?.let { return it }
      }
    }
    return view
  }

  private fun isInside(view: View, ancestor: View): Boolean {
    var current: View? = view
    while (current != null) {
      if (current === ancestor) return true
      current = current.parent as? View
    }
    return false
  }

  companion object : HybridPersistentSheetProbeSpec.Companion {
    override fun constructor(): HybridPersistentSheetProbe = HybridPersistentSheetProbe()
  }
}
