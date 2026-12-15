package com.margelo.nitro.uikit

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.RippleDrawable
import android.graphics.drawable.StateListDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.DecelerateInterpolator
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private class SemanticsGroup(context: Context) : NitroViewGroup(context) {
  /** Below one, the element shrinks while pressed and springs back on release. */
  var pressedScale = 1f
    set(value) {
      field = value
      if (value == 1f) {
        animate().cancel()
        scaleX = 1f
        scaleY = 1f
      }
    }
  var pressInMillis = 80L
  var releaseMillis = 300L
  var groupsChildren = false
  var reportsActivationOrigin = false
  var clickFromTouch = false
    private set
  private val clearTouchOrigin = Runnable { clickFromTouch = false }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!reportsActivationOrigin || event.actionMasked != MotionEvent.ACTION_UP ||
      !event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)) return super.onTouchEvent(event)

    removeCallbacks(clearTouchOrigin)
    clickFromTouch = true
    val handled = super.onTouchEvent(event)
    // View may post performClick while releasing its pressed state.
    post(clearTouchOrigin)
    return handled
  }

  override fun setPressed(pressed: Boolean) {
    val changed = pressed != isPressed
    super.setPressed(pressed)
    if (!changed || pressedScale == 1f) return
    // ViewPropertyAnimator retargets from the scale on screen, so a second press never jumps.
    val target = if (pressed) pressedScale else 1f
    animate().scaleX(target).scaleY(target)
      .setDuration(if (pressed) pressInMillis else releaseMillis)
      .setInterpolator(DecelerateInterpolator())
      .start()
  }

  override fun performClick(): Boolean {
    return try {
      super.performClick()
    } finally {
      clickFromTouch = false
    }
  }

  override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
    return withoutTouchOrigin { super.onKeyUp(keyCode, event) }
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean {
    return withoutTouchOrigin { super.performAccessibilityAction(action, arguments) }
  }

  private inline fun <T> withoutTouchOrigin(action: () -> T): T {
    val pending = clickFromTouch
    clickFromTouch = false
    return try {
      action()
    } finally {
      clickFromTouch = pending
    }
  }

  override fun addChildrenForAccessibility(outChildren: ArrayList<View>) {
    if (!groupsChildren) super.addChildrenForAccessibility(outChildren)
  }
}

class HybridNativeSemanticsView private constructor(
  private val view: SemanticsGroup,
  override val nativeState: ViewState,
) : HybridNativeSemanticsViewSpec(), NativeView, ViewOperations by nativeState {
  override var label: String? = null
  override var role: String? = null
  override var value: String? = null
  override var hint: String? = null
  override var checked: String? = null
  override var selected: Boolean = false
  override var disabled: Boolean = false
  override var busy: Boolean = false
  override var busyLabel: String? = null
  override var heading: Boolean = false
  override var accessibilityHidden: Boolean = false
  override var actions: Array<AccessibilityAction> = emptyArray()
  override var onActivate: Callback<() -> Unit>? = null
  override var onActivateWithOrigin: Callback<(Boolean) -> Unit>? = null
  /** iOS dims by this share; Android keeps the ripple. */
  override var pressedOpacity: Double = 0.7
  override var releaseDuration: Double = 0.15
  /** iOS tints the background instead of dimming; the Android ripple already does. */
  override var highlightOpacity: Double = 0.0
  override var highlightColor: Double? = null
  override var pressedScale: Double = 1.0
    set(value) {
      field = value
      view.pressedScale = value.toFloat()
    }
  override var pressInDuration: Double = 0.08
    set(value) {
      field = value
      view.pressInMillis = (value * 1000).toLong()
    }
  override var scaleReleaseDuration: Double = 0.3
    set(value) {
      field = value
      view.releaseMillis = (value * 1000).toLong()
    }
  override var scaleReleaseDampingRatio: Double = 0.86
  private var staticHighlight: Boolean? = null

  init {
    nativeState.bind(this)
    view.accessibilityDelegate = object : View.AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        val node = AccessibilityNodeInfoCompat.wrap(info)
        info.className = when (role) {
          "button", "link", "tab", "menuitem" -> "android.widget.Button"
          "checkbox" -> "android.widget.CheckBox"
          "switch" -> "android.widget.Switch"
          "radio" -> "android.widget.RadioButton"
          "slider" -> "android.widget.SeekBar"
          "image" -> "android.widget.ImageView"
          "text", "alert" -> "android.widget.TextView"
          "progressbar" -> "android.widget.ProgressBar"
          "search" -> "android.widget.EditText"
          else -> host.javaClass.name
        }
        node.isHeading = heading
        node.hintText = hint
        info.isCheckable = checked != null
        info.isChecked = checked == "checked"
        info.text = value
        node.stateDescription = listOfNotNull(
          checked?.takeIf { it == "mixed" },
          busyLabel?.takeIf { busy },
        ).joinToString(", ").ifEmpty { null }
        if (!disabled) actions.forEachIndexed { index, action ->
          info.addAction(AccessibilityNodeInfo.AccessibilityAction(ACTION_BASE + index, action.name))
        }
      }

      override fun performAccessibilityAction(host: View, action: Int, args: Bundle?): Boolean {
        val custom = actions.getOrNull(action - ACTION_BASE)
        if (!disabled && host.isAttachedToWindow && custom != null) {
          custom.perform.callOnUI()
          return true
        }
        return super.performAccessibilityAction(host, action, args)
      }
    }
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    view.contentDescription = label
    view.isSelected = selected
    view.isEnabled = !disabled
    val isGrouped = label != null || role != null || heading
    view.importantForAccessibility = when {
      accessibilityHidden -> View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      isGrouped -> View.IMPORTANT_FOR_ACCESSIBILITY_YES
      else -> View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
    }
    val activates = onActivate != null || onActivateWithOrigin != null
    view.reportsActivationOrigin = onActivateWithOrigin != null
    view.groupsChildren = isGrouped && role != "group" && activates
    view.setOnClickListener(if (!activates) null else View.OnClickListener {
      if (!disabled && view.isAttachedToWindow) {
        val action = onActivateWithOrigin
        if (action != null) action.callOnUI(view.clickFromTouch) else onActivate?.callOnUI()
      }
    })
    view.isClickable = activates && !disabled
    view.isFocusable = activates
    // Reduced motion keeps a pressed highlight without the ripple's spreading circle. Both draw the
    // theme's highlight colour, so the press stays visible on dark surfaces.
    val reduced = releaseDuration <= 0.0
    if (activates && (view.foreground == null || staticHighlight != reduced)) {
      val highlight = rippleColor(view)
      view.foreground = if (reduced) {
        val pressed = intArrayOf(android.R.attr.state_pressed)
        StateListDrawable().apply {
          addState(pressed, ColorDrawable(highlight.getColorForState(pressed, highlight.defaultColor)))
        }
      } else {
        RippleDrawable(highlight, null, ColorDrawable(Color.WHITE))
      }
      staticHighlight = reduced
    } else if (!activates) {
      view.foreground = null
      staticHighlight = null
    }
  }

  /**
   * The theme's highlight for content in the current night mode: dark ink on light surfaces, light
   * ink on dark ones. A fixed black ripple disappears on a dark surface.
   */
  private fun rippleColor(view: View): ColorStateList {
    val value = TypedValue()
    val resolved = view.context.theme.resolveAttribute(android.R.attr.colorControlHighlight, value, true)
    if (resolved && value.resourceId != 0) {
      return view.context.getColorStateList(value.resourceId)
    }
    if (resolved && value.type in TypedValue.TYPE_FIRST_COLOR_INT..TypedValue.TYPE_LAST_COLOR_INT) {
      return ColorStateList.valueOf(value.data)
    }
    val night = view.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
    return ColorStateList.valueOf(if (night == Configuration.UI_MODE_NIGHT_YES) 0x33FFFFFF else 0x33000000)
  }

  companion object : HybridNativeSemanticsViewSpec.Companion {
    private const val ACTION_BASE = 0x01020000

    override fun constructor(): HybridNativeSemanticsView {
      val view = SemanticsGroup(AndroidHost.context)
      return HybridNativeSemanticsView(view, ViewState(view))
    }
  }
}
