package com.margelo.nitro.uikit

import android.content.Context
import android.os.Bundle
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.Frame
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

/** One accessibility node around its content. Android's own touch handling reports the press. */
private class PressableGroup(context: Context) : NitroViewGroup(context) {
  var pressedChanged: ((Boolean) -> Unit)? = null
  var isTouchActivation = false
    private set

  override fun onTouchEvent(event: MotionEvent): Boolean {
    isTouchActivation = event.actionMasked != MotionEvent.ACTION_CANCEL &&
      event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)
    return super.onTouchEvent(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    isTouchActivation = false
    return super.dispatchKeyEvent(event)
  }

  override fun addChildrenForAccessibility(outChildren: ArrayList<View>) {}

  override fun setPressed(pressed: Boolean) {
    val changed = pressed != isPressed
    super.setPressed(pressed)
    if (changed) pressedChanged?.invoke(pressed)
  }

  // Children draw their own pressed state only through the feedback JavaScript animates.
  override fun dispatchSetPressed(pressed: Boolean) {}
}

class HybridNativePressable private constructor(
  private val view: PressableGroup,
  override val nativeState: ViewState,
) : HybridNativePressableSpec(), NativeView, ViewOperations by nativeState {
  override var label: String? = null
  override var role: String? = null
  override var hint: String? = null
  override var value: String? = null
  override var selected: Boolean = false
  override var disabled: Boolean = false
  override var busy: Boolean = false
  override var busyLabel: String? = null
  /** Minimum native touch size in density-independent pixels. */
  override var minimumHitSize: Double = 44.0
  /** Android uses the system long-press timeout. */
  override var longPressDuration: Double = 0.5
  override var longPressLabel: String? = null
  override var onPress: Callback<(Boolean) -> Unit>? = null
  override var onLongPress: Callback<(Boolean) -> Unit>? = null
  override var onPressedChange: Callback<(Boolean) -> Unit>? = null
  private val blocksPress: Boolean get() = disabled || busy

  init {
    nativeState.bind(this)
    view.pressedChanged = { pressed -> onPressedChange?.callOnUI(pressed) }
    view.setOnClickListener {
      if (!blocksPress && view.isAttachedToWindow) onPress?.callOnUI(view.isTouchActivation)
    }
    view.accessibilityDelegate = object : View.AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        val node = AccessibilityNodeInfoCompat.wrap(info)
        info.className = "android.widget.Button"
        node.roleDescription = if (role == "link") "link" else null
        node.hintText = hint
        info.text = value
        node.stateDescription = busyLabel?.takeIf { busy }
        if (blocksPress || onPress == null) {
          info.removeAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK)
        }
        val label = longPressLabel
        if (label != null && onLongPress != null && !blocksPress) {
          info.addAction(AccessibilityNodeInfo.AccessibilityAction(AccessibilityNodeInfo.ACTION_LONG_CLICK, label))
        }
      }

      override fun performAccessibilityAction(host: View, action: Int, args: Bundle?): Boolean {
        val activate = when (action) {
          AccessibilityNodeInfo.ACTION_CLICK -> onPress
          AccessibilityNodeInfo.ACTION_LONG_CLICK -> onLongPress
          else -> return super.performAccessibilityAction(host, action, args)
        }
        if (!blocksPress && host.isAttachedToWindow && activate != null) {
          activate.callOnUI(false)
          return true
        }
        return false
      }
    }
  }

  override fun setFrame(frame: Frame) {
    val width = maxOf(frame.width, minimumHitSize)
    val height = maxOf(frame.height, minimumHitSize)
    // The usual layout already reserves this space and centers the smaller visual surface.
    // Grow the native bounds as well if a caller provides smaller layout constraints.
    val x = frame.x - (width - frame.width) / 2
    val y = frame.y - (height - frame.height) / 2
    nativeState.setFrame(Frame(x, y, width, height))
    // Keep Yoga's children at their original coordinates. The native scroll offset shifts
    // both drawing and child hit testing back by exactly the rounded origin change.
    val density = nativeState.density
    view.scrollTo(
      (x * density).roundToInt() - (frame.x * density).roundToInt(),
      (y * density).roundToInt() - (frame.y * density).roundToInt(),
    )
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    view.contentDescription = label
    view.isSelected = selected
    if (blocksPress && view.isEnabled) {
      view.cancelPendingInputEvents()
      view.isPressed = false
    }
    view.isEnabled = !blocksPress
    view.isClickable = !blocksPress && onPress != null
    view.isFocusable = true
    view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
    val longPress = onLongPress
    view.setOnLongClickListener(if (longPress == null) null else View.OnLongClickListener {
      if (blocksPress || !view.isAttachedToWindow) return@OnLongClickListener false
      longPress.callOnUI(view.isTouchActivation)
      true
    })
    view.isLongClickable = longPress != null && !blocksPress
  }

  companion object : HybridNativePressableSpec.Companion {
    override fun constructor(): HybridNativePressable {
      val view = PressableGroup(AndroidHost.context)
      return HybridNativePressable(view, ViewState(view))
    }
  }
}
