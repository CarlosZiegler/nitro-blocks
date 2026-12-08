package com.margelo.nitro.uikit

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import com.google.android.material.R
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.Frame
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.roundToInt

/**
 * Presents its children in a Material bottom sheet expanded to the content height. The children
 * live in [content], laid out by the renderer at the host's frame; presenting moves [content] into
 * the sheet and dismissing moves it back into the invisible anchor.
 */
class HybridNativeCalendarSheet private constructor(
  private val anchor: FrameLayout,
  private val content: NitroViewGroup,
  override val nativeState: ViewState,
) : HybridNativeCalendarSheetSpec(), NativeView, ViewOperations by nativeState {
  override var open = false
  override var label = ""
  override var dark = false
  override var animatePresentation = true
  override var dismissible = true
  override var grabber = true
  override var sheetColor: Double? = null
  override var backdropColor: Double? = null
  override var sheetCornerRadius = 16.0
  override var returnFocus: HybridViewSpec? = null
  override var onDismiss: Callback<() -> Unit>? = null

  private var dialog: BottomSheetDialog? = null
  private var fragment: KitDialogFragment? = null
  private var sheet: FrameLayout? = null
  private var handle: View? = null
  private var previousFocus: View? = null
  private var dismissing = false

  init {
    nativeState.bind(this)
    anchor.visibility = View.INVISIBLE
    content.tag = nativeState
    anchor.addView(content)
    anchor.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { view.post(::updatePresentation) }
      override fun onViewDetachedFromWindow(view: View) { close() }
    })
  }

  override fun appendChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    content.addView(state.view)
    state.parentReference = this
  }

  override fun insertBefore(child: HybridViewSpec, beforeChild: HybridViewSpec) {
    if (child === beforeChild) return
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    content.addView(state.view, content.indexOfChild(ViewState.of(beforeChild).view))
    state.parentReference = this
  }

  override fun removeChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    content.removeView(state.view)
    state.parentReference = null
  }

  override fun setFrame(frame: Frame) {
    nativeState.setFrame(frame)
    val width = (frame.width * nativeState.density).roundToInt()
    val height = (frame.height * nativeState.density).roundToInt()
    val previous = content.layoutParams as? FrameLayout.LayoutParams
    if (previous == null || previous.width != width || previous.height != height) {
      content.layoutParams = FrameLayout.LayoutParams(width, height, Gravity.CENTER_HORIZONTAL)
      dialog?.behavior?.peekHeight = height
      anchor.post(::updatePresentation)
    }
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    dialog?.let(::applyStyle)
    anchor.post(::updatePresentation)
  }

  private fun updatePresentation() {
    if (!open || !anchor.isAttachedToWindow) {
      close()
      return
    }
    if (dialog != null) return
    val activity = AndroidHost.activity
    val manager = activity.supportFragmentManager
    if (activity.isFinishing || activity.isDestroyed || manager.isStateSaved || manager.isDestroyed) return
    val height = content.layoutParams?.height ?: 0
    if (nativeState.layoutFrame.width <= 0 || height <= 0) return

    val trigger = returnFocus?.let { ViewState.of(it).view }
    val focused = activity.currentFocus
    previousFocus = if (anchor.isInTouchMode) trigger ?: focused else focused ?: trigger

    val theme = if (dark) R.style.Theme_Material3_Dark_BottomSheetDialog else R.style.Theme_Material3_Light_BottomSheetDialog
    val presented = BottomSheetDialog(activity, theme)
    (content.parent as? ViewGroup)?.removeView(content)
    val frame = FrameLayout(presented.context)
    frame.addView(content)
    val pill = View(presented.context).apply {
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
      val density = resources.displayMetrics.density
      layoutParams = FrameLayout.LayoutParams((32 * density).roundToInt(), (4 * density).roundToInt(), Gravity.TOP or Gravity.CENTER_HORIZONTAL)
        .apply { topMargin = (8 * density).roundToInt() }
    }
    frame.addView(pill)
    handle = pill
    sheet = frame
    presented.setContentView(frame, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    presented.setTitle(label)
    presented.behavior.apply {
      skipCollapsed = true
      peekHeight = height
      state = BottomSheetBehavior.STATE_EXPANDED
    }
    dialog = presented
    applyStyle(presented)

    val host = KitDialogFragment().apply {
      ownedDialog = presented
      setCancelable(dismissible)
      cancelled = { if (!dismissing) runCatching { onDismiss?.callSync() } }
      dismissed = {
        this@HybridNativeCalendarSheet.dialog = null
        this@HybridNativeCalendarSheet.fragment = null
        sheet = null
        handle = null
        dismissing = false
        restoreContent()
        anchor.post(::updatePresentation)
      }
    }
    fragment = host
    host.showNow(manager, "nitro-sdk-calendar-sheet-" + System.identityHashCode(this))
    presented.window?.let { window ->
      if (!animatePresentation) window.setWindowAnimations(0)
      ViewCompat.setAccessibilityPaneTitle(window.decorView, label)
    }
    // The theme's sheet surface would paint behind our rounded background.
    presented.findViewById<View>(R.id.design_bottom_sheet)?.background = null
  }

  private fun applyStyle(presented: BottomSheetDialog) {
    val density = anchor.resources.displayMetrics.density
    val radius = sheetCornerRadius.toFloat() * density
    sheet?.background = GradientDrawable().apply {
      setColor(sheetColor?.rgbaToArgb() ?: if (dark) Color.rgb(28, 28, 30) else Color.WHITE)
      cornerRadii = floatArrayOf(radius, radius, radius, radius, 0f, 0f, 0f, 0f)
    }
    handle?.apply {
      visibility = if (grabber) View.VISIBLE else View.GONE
      background = GradientDrawable().apply {
        setColor(if (dark) 0x66FFFFFF else 0x33000000)
        cornerRadius = 2f * density
      }
    }
    fragment?.setCancelable(dismissible)
    presented.setCancelable(dismissible)
    presented.setCanceledOnTouchOutside(dismissible)
    presented.behavior.isDraggable = dismissible
    presented.behavior.isHideable = dismissible
    presented.setTitle(label)
    presented.window?.let { window ->
      ViewCompat.setAccessibilityPaneTitle(window.decorView, label)
      // A window dim is always black; the backdrop color contributes its alpha.
      backdropColor?.let { window.setDimAmount((it.rgbaToArgb() ushr 24) / 255f) }
    }
  }

  private fun close() {
    val current = dialog ?: return
    if (dismissing) return
    dismissing = true
    fragment?.dismissAllowingStateLoss() ?: current.dismiss()
  }

  private fun restoreContent() {
    if (content.parent !== anchor) {
      (content.parent as? ViewGroup)?.removeView(content)
      anchor.addView(content)
    }
    val focus = returnFocus?.let { ViewState.of(it).view } ?: previousFocus
    previousFocus = null
    focus?.post {
      if (focus.isAttachedToWindow && dialog == null && !open) {
        if (!focus.isInTouchMode) focus.requestFocus()
        focus.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
      }
    }
  }

  companion object : HybridNativeCalendarSheetSpec.Companion {
    override fun constructor(): HybridNativeCalendarSheet {
      val anchor = FrameLayout(AndroidHost.context)
      return HybridNativeCalendarSheet(anchor, NitroViewGroup(AndroidHost.context), ViewState(anchor))
    }
  }
}
