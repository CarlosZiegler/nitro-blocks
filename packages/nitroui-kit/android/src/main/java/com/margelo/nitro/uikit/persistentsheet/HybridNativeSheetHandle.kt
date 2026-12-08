package com.margelo.nitro.uikit

import android.content.Context
import android.os.Bundle
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.DecelerateInterpolator
import androidx.core.view.AccessibilityDelegateCompat
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.AccessibilityActionCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.RangeInfoCompat
import androidx.core.view.accessibility.AccessibilityViewCommand
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.lang.ref.WeakReference

/**
 * The grabber as one adjustable TalkBack element, announced like a seek bar: scrolling forward or
 * backward (or the volume keys) moves one detent, double-tapping (or a finger's tap) moves up one
 * and from the highest back to the lowest, and two custom actions jump to either end. Its state
 * is the current detent's name.
 */
internal class SheetHandleLayout(context: Context) : NitroViewGroup(context), SheetObserver {
  private var sheetReference = WeakReference<PersistentSheetLayout>(null)
  var sheet: PersistentSheetLayout?
    get() = sheetReference.get()
    set(value) {
      val previous = sheetReference.get()
      if (previous === value) return
      previous?.removeObserver(this)
      sheetReference = WeakReference(value)
      value?.addObserver(this)
      updateAccessibility()
    }
  var detentLabels: List<String> = emptyList()
    set(value) {
      field = value
      updateAccessibility()
    }
  var expandLabel = ""
    set(value) {
      field = value
      updateAccessibility()
    }
  var collapseLabel = ""
    set(value) {
      field = value
      updateAccessibility()
    }
  private var shownIndex = -1
  private var shownCount = -1
  private val customActions = mutableListOf<Int>()
  var pressOpacity = 1f
  var pressReleaseDuration = 0L
  private val releaseInterpolator = DecelerateInterpolator()
  private var touchActivation = false

  override val dimsContent: Boolean get() = false

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    isFocusable = true
    setOnClickListener {
      val reason = if (touchActivation) SheetReason.HANDLE else SheetReason.ACCESSIBILITY
      touchActivation = false
      sheet?.cycle(reason)
    }
    ViewCompat.setAccessibilityDelegate(this, object : AccessibilityDelegateCompat() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfoCompat) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        info.className = "android.widget.SeekBar"
        val current = sheet ?: return
        if (current.heights.size > 1) {
          info.rangeInfo = RangeInfoCompat.obtain(
            RangeInfoCompat.RANGE_TYPE_INT, 0f, current.heights.lastIndex.toFloat(), current.index.toFloat(),
          )
        }
      }
    })
  }

  /** One element: the grabber's drawing has nothing to say on its own. */
  override fun addChildrenForAccessibility(outChildren: ArrayList<View>) {}

  override fun onTouchEvent(event: MotionEvent): Boolean {
    touchActivation = event.actionMasked != MotionEvent.ACTION_CANCEL &&
      event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)
    return super.onTouchEvent(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    touchActivation = false
    return super.dispatchKeyEvent(event)
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
    if (action == AccessibilityNodeInfo.ACTION_CLICK) touchActivation = false
    return super.performAccessibilityAction(action, arguments)
  }

  override fun setPressed(pressed: Boolean) {
    val changed = isPressed != pressed
    super.setPressed(pressed)
    if (!changed) return
    val content = getChildAt(0) ?: return
    content.animate().cancel()
    if (pressed) {
      if (sheet?.canMove == true) content.alpha = pressOpacity
    } else {
      content.animate().alpha(1f).setDuration(pressReleaseDuration).setInterpolator(releaseInterpolator).start()
    }
  }

  override fun sheetDidUpdate(sheet: PersistentSheetLayout) {
    // Runs every frame while the sheet moves; the strings change only with the detent.
    if (sheet.index != shownIndex || sheet.heights.size != shownCount) updateAccessibility()
  }

  private fun updateAccessibility() {
    val current = sheet
    val index = current?.index ?: 0
    val count = current?.heights?.size ?: 0
    shownIndex = index
    shownCount = count
    ViewCompat.setStateDescription(this, detentLabels.getOrNull(index))
    replace(AccessibilityActionCompat.ACTION_SCROLL_FORWARD, count > 1 && index < count - 1) {
      sheet?.step(1, SheetReason.ACCESSIBILITY) == true
    }
    replace(AccessibilityActionCompat.ACTION_SCROLL_BACKWARD, count > 1 && index > 0) {
      sheet?.step(-1, SheetReason.ACCESSIBILITY) == true
    }
    for (id in customActions) ViewCompat.removeAccessibilityAction(this, id)
    customActions.clear()
    if (count <= 1) return
    if (index < count - 1) addCustomAction(expandLabel) { jump(count - 1) }
    if (index > 0) addCustomAction(collapseLabel) { jump(0) }
  }

  private fun replace(action: AccessibilityActionCompat, available: Boolean, perform: () -> Boolean) {
    val command = if (available) AccessibilityViewCommand { _, _ -> perform() } else null
    ViewCompat.replaceAccessibilityAction(this, action, null, command)
  }

  private fun addCustomAction(label: String, perform: () -> Boolean) {
    if (label.isEmpty()) return
    val id = ViewCompat.addAccessibilityAction(this, label) { _, _ -> perform() }
    if (id != View.NO_ID) customActions.add(id)
  }

  private fun jump(target: Int): Boolean {
    val current = sheet ?: return false
    if (!current.dragEnabled || target !in current.heights.indices || current.index == target) return false
    current.move(target, 0f, SheetReason.ACCESSIBILITY)
    return true
  }
}

class HybridNativeSheetHandle private constructor(
  private val view: SheetHandleLayout,
  override val nativeState: ViewState,
) : HybridNativeSheetHandleSpec(), NativeView, ViewOperations by nativeState {
  override var sheet: HybridNativePersistentSheetSpec? = null
    set(value) {
      field = value
      view.sheet = (value as? HybridNativePersistentSheet)?.panel
    }
  override var label: String = ""
    set(value) {
      field = value
      view.contentDescription = value
    }
  override var detentLabels: Array<String> = emptyArray()
    set(value) {
      field = value
      view.detentLabels = value.toList()
    }
  override var expandLabel: String = ""
    set(value) {
      field = value
      view.expandLabel = value
    }
  override var collapseLabel: String = ""
    set(value) {
      field = value
      view.collapseLabel = value
    }
  override var pressOpacity: Double = 1.0
    set(value) {
      field = value
      view.pressOpacity = value.toFloat()
    }
  override var pressReleaseDuration: Double = 0.0
    set(value) {
      field = value
      view.pressReleaseDuration = (value * 1_000).toLong()
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeSheetHandleSpec.Companion {
    override fun constructor(): HybridNativeSheetHandle {
      val view = SheetHandleLayout(AndroidHost.context)
      return HybridNativeSheetHandle(view, ViewState(view))
    }
  }
}
