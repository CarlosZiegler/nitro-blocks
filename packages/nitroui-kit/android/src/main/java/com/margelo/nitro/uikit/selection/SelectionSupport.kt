package com.margelo.nitro.uikit

import android.content.res.ColorStateList
import android.graphics.Color
import android.view.View
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.renderer.LayoutNode
import kotlin.math.roundToInt

internal fun selectionMeasure(view: View): LayoutNode.Measure =
  LayoutNode.Measure { width, widthMode, height, heightMode ->
    val density = view.resources.displayMetrics.density
    fun spec(size: Float, mode: Int): Int {
      if (mode == 0 || !size.isFinite()) return View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
      val pixels = (size.coerceAtLeast(0f) * density).roundToInt()
      val constraint = if (mode == 1) View.MeasureSpec.EXACTLY else View.MeasureSpec.AT_MOST
      return View.MeasureSpec.makeMeasureSpec(pixels, constraint)
    }
    view.measure(spec(width, widthMode), spec(height, heightMode))
    val measuredWidth = view.measuredWidth / density
    val measuredHeight = view.measuredHeight / density
    (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
  }

internal fun selectionTapTarget(view: View, width: Int = 48) {
  val density = view.resources.displayMetrics.density
  view.minimumWidth = maxOf(view.minimumWidth, (width * density).roundToInt())
  view.minimumHeight = maxOf(view.minimumHeight, (48 * density).roundToInt())
}

internal fun selectionHint(view: View, hint: () -> String?) {
  val delegate = ViewCompat.getAccessibilityDelegate(view) ?: AccessibilityDelegateCompat()
  ViewCompat.setAccessibilityDelegate(view, object : AccessibilityDelegateCompat() {
    override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
      delegate.onInitializeAccessibilityNodeInfo(host, info)
      info.hintText = hint()
    }
  })
}

internal fun selectionEnabledTint(color: Int): ColorStateList {
  val disabled = (color and 0x00ffffff) or ((Color.alpha(color) * 0.45f).roundToInt() shl 24)
  return ColorStateList(
    arrayOf(intArrayOf(-android.R.attr.state_enabled), intArrayOf()),
    intArrayOf(disabled, color),
  )
}
