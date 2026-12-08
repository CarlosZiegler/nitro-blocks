package com.margelo.nitro.uikit

import android.app.AlertDialog
import android.app.Dialog
import android.content.Context
import android.content.DialogInterface
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.PopupWindow
import android.widget.TextView
import androidx.fragment.app.DialogFragment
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

class KitDialogFragment : DialogFragment() {
  internal var ownedDialog: Dialog? = null
  internal var cancelled: (() -> Unit)? = null
  internal var dismissed: (() -> Unit)? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // After a configuration change the fragment manager restores this fragment without the dialog
    // it hosted. It must not show a window of its own (an empty one never draws and stalls the new
    // activity's first frame); the presentation creates a fresh dialog when it reattaches.
    if (ownedDialog == null) {
      showsDialog = false
      parentFragmentManager.beginTransaction().remove(this).commitAllowingStateLoss()
    }
  }

  override fun onCreateDialog(savedInstanceState: Bundle?): Dialog =
    ownedDialog ?: super.onCreateDialog(savedInstanceState)

  override fun onCancel(dialog: DialogInterface) {
    super.onCancel(dialog)
    cancelled?.invoke()
  }

  override fun onDismiss(dialog: DialogInterface) {
    super.onDismiss(dialog)
    dismissed?.invoke()
    ownedDialog = null
    cancelled = null
    dismissed = null
  }
}

private class DialogAnchor(context: Context) : FrameLayout(context) {
  var gainedWindowFocus: (() -> Unit)? = null

  override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
    super.onWindowFocusChanged(hasWindowFocus)
    if (hasWindowFocus) gainedWindowFocus?.invoke()
  }
}

/** Centers the React panel in the available part of the window, clipping it if the IME is tall. */
private class DialogPanelArea(context: Context, content: View) : FrameLayout(context) {
  var preferredWidth = 0
  var preferredHeight = 0

  init {
    addView(content, LayoutParams(0, 0, Gravity.CENTER))
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val width = (MeasureSpec.getSize(widthMeasureSpec) - paddingLeft - paddingRight).coerceAtLeast(0)
    val height = (MeasureSpec.getSize(heightMeasureSpec) - paddingTop - paddingBottom).coerceAtLeast(0)
    val params = getChildAt(0).layoutParams
    params.width = minOf(preferredWidth, width)
    params.height = minOf(preferredHeight, height)
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }
}

class HybridNativeDialog private constructor(
  private val anchor: DialogAnchor,
  private val content: NitroViewGroup,
  override val nativeState: ViewState,
) : HybridNativeDialogSpec(), NativeView, ViewOperations by nativeState {
  override var open = false
  override var custom = false
  override var presentationMode = DialogPresentation.DIALOG
  override var arrow = PopoverArrow.ANY
  override var glass = false
  override var overlayColor: Double? = null
  override var backdropColor: Double? = null
  override var scrim = ScrimStyle.DIM
  override var scrimColor: Double? = null
  override var scrimMaterial = ScrimMaterial.THIN
  override var scrimIntensity = 1.0
  override var dismissOnScrimPress = false
  override var motion: PresentationMotion? = null
  override var title = ""
  override var message: String? = null
  override var cancelLabel = ""
  override var choices: Array<DialogChoice> = emptyArray()
  override var dark = false
  override var animatePresentation = true
  override var returnFocus: HybridViewSpec? = null
  override var placementInsets: DialogPlacementInsets? = null
  override var onChoice: Callback<(String) -> Unit>? = null
  override var onCancel: Callback<(reason: DismissReason) -> Unit>? = null
  private var current: Dialog? = null
  private var popup: PopupWindow? = null
  private var previousFocus: View? = null
  private var fragment: KitDialogFragment? = null
  private var dismissing = false
  private var overlay: PresentationScrim? = null
  private var panelArea: DialogPanelArea? = null
  private var contentWidth = 0
  private var contentHeight = 0
  private var wasAlertPlaced = false
  private val spring = PresentationSpring(::render)

  init {
    nativeState.bind(this)
    anchor.visibility = View.INVISIBLE
    content.tag = nativeState
    anchor.addView(content)
    anchor.gainedWindowFocus = { anchor.post(::updatePresentation) }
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
    if (custom) {
      val width = (frame.width * nativeState.density).roundToInt()
      val height = (frame.height * nativeState.density).roundToInt()
      if (contentWidth != width || contentHeight != height) {
        contentWidth = width
        contentHeight = height
        val panel = panelArea
        if (panel != null) {
          panel.preferredWidth = width
          panel.preferredHeight = height
          panel.requestLayout()
        } else if (popup == null) {
          content.layoutParams = FrameLayout.LayoutParams(width, height, Gravity.CENTER)
        }
        anchor.post(::updatePresentation)
      }
    }
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    anchor.post(::updatePresentation)
  }

  private fun updatePresentation() {
    if (!open || !anchor.isAttachedToWindow) {
      close()
      return
    }
    if (current != null || popup != null) {
      // Reopened while the custom dialog fades out: reverse from where it is.
      if (overlay != null) {
        configureOverlay()
        panelArea?.requestApplyInsets()
        if (dismissing && spring.isRunning) {
          dismissing = false
          animateIn()
        }
      } else {
        current?.let(::placeAlert)
        popup?.let { window ->
          val trigger = returnFocus?.let { ViewState.of(it).view }
          if (trigger?.isAttachedToWindow == true) {
            val frame = popoverFrame(trigger)
            if (frame.width > 0 && frame.height > 0) window.update(frame.left, frame.top, frame.width, frame.height)
            else close()
          }
        }
      }
      return
    }
    val activity = AndroidHost.activity
    val manager = activity.supportFragmentManager
    if (activity.isFinishing || activity.isDestroyed || (custom && (manager.isStateSaved || manager.isDestroyed))) return
    if (custom && nativeState.layoutFrame.width <= 0) return
    val trigger = returnFocus?.let { ViewState.of(it).view }
    if (presentationMode != DialogPresentation.DIALOG && trigger?.isAttachedToWindow != true) return
    val focused = activity.currentFocus
    previousFocus = if (anchor.isInTouchMode) trigger ?: focused else focused ?: trigger
    if (presentationMode == DialogPresentation.POPOVER && trigger != null) {
      showPopover(trigger)
      return
    }
    if (custom) {
      showCustom(manager)
      return
    }
    val actionSheet = presentationMode == DialogPresentation.ACTION_SHEET
    val destructiveColor = if (dark) Color.rgb(255, 138, 128) else Color.rgb(180, 35, 24)
    val theme = if (dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert
    val builder = AlertDialog.Builder(activity, theme)
    val standardButtons = !actionSheet && choices.size <= 2
    when {
      standardButtons -> {
        builder.setTitle(title).setMessage(message).setNegativeButton(cancelLabel, null)
        choices.getOrNull(0)?.let { builder.setPositiveButton(it.label, null) }
        choices.getOrNull(1)?.let { builder.setNeutralButton(it.label, null) }
      }
      else -> {
        val items = LinearLayout(builder.context).apply {
          orientation = LinearLayout.VERTICAL
          val padding = (resources.displayMetrics.density * 20).toInt()
          setPadding(padding, 0, padding, 0)
          message?.let { addView(TextView(context).apply { text = it }) }
          choices.filter { !actionSheet || it.cancel != true }.forEach { choice ->
            addView(Button(context).apply {
              text = choice.label
              isAllCaps = false
              isEnabled = !choice.disabled
              if (choice.destructive) setTextColor(destructiveColor)
              setOnClickListener { runCatching { onChoice?.callSync(choice.id) } }
            })
          }
        }
        val scroll = ScrollView(builder.context).apply { addView(items) }
        builder.setTitle(title).setView(scroll)
        val negativeLabel = if (actionSheet) choices.firstOrNull { it.cancel == true }?.label else cancelLabel
        if (negativeLabel != null) builder.setNegativeButton(negativeLabel, null)
      }
    }
    val dialog = builder.create()
    current = dialog
    dialog.setCanceledOnTouchOutside(actionSheet)
    // Back and a touch outside both cancel a platform dialog. Remember an outside touch so the
    // cancellation reports `overlay` for it and `escape` for Back.
    var touchedOutside = false
    val cancel: () -> Unit = {
      val reason = if (touchedOutside) DismissReason.OVERLAY else DismissReason.ESCAPE
      touchedOutside = false
      runCatching { onCancel?.callSync(reason) }
      Unit
    }
    val dismissed = {
      current = null
      wasAlertPlaced = false
      dismissing = false
      fragment = null
      restoreContent()
      anchor.post(::updatePresentation)
      Unit
    }
    dialog.setOnCancelListener { cancel() }
    dialog.setOnDismissListener { dismissed() }
    dialog.show()
    placeAlert(dialog)
    dialog.window?.decorView?.setOnTouchListener { view, event ->
      if (event.actionMasked == MotionEvent.ACTION_DOWN || event.actionMasked == MotionEvent.ACTION_OUTSIDE) {
        touchedOutside = event.actionMasked == MotionEvent.ACTION_OUTSIDE ||
          event.x < 0 || event.y < 0 || event.x > view.width || event.y > view.height
      }
      false
    }
    if (!animatePresentation) dialog.window?.setWindowAnimations(0)
    run {
      styleDialogButtons(dialog, dark)
      val cancelChoice = choices.firstOrNull { actionSheet && it.cancel == true }
      dialog.getButton(DialogInterface.BUTTON_NEGATIVE)?.apply {
        isEnabled = cancelChoice?.disabled != true
        setOnClickListener {
          if (cancelChoice == null) runCatching { onCancel?.callSync(DismissReason.CANCEL) }
          else runCatching { onChoice?.callSync(cancelChoice.id) }
        }
      }
      if (standardButtons) choices.forEachIndexed { index, choice ->
        val button = dialog.getButton(if (index == 0) DialogInterface.BUTTON_POSITIVE else DialogInterface.BUTTON_NEUTRAL)
        button.isEnabled = !choice.disabled
        if (choice.destructive) button.setTextColor(destructiveColor)
        button.setOnClickListener { runCatching { onChoice?.callSync(choice.id) } }
      }
    }
  }

  private fun placeAlert(dialog: Dialog) {
    val window = dialog.window ?: return
    val placement = placementInsets
    if (placement == null && !wasAlertPlaced) return
    // Dialog windows use the visible window as the center-gravity reference.
    val visible = overlayBounds(anchor, null)
    val region = overlayBounds(anchor, placement)
    if (region.width == 0 || region.height == 0) return
    wasAlertPlaced = placement != null
    val attributes = window.attributes
    val x = (region.left + region.right - visible.left - visible.right) / 2
    val y = (region.top + region.bottom - visible.top - visible.bottom) / 2
    val width = if (placement == null) ViewGroup.LayoutParams.WRAP_CONTENT else minOf(
      region.width, (420 * nativeState.density).roundToInt(),
    )
    if (attributes.x == x && attributes.y == y && attributes.width == width && attributes.gravity == Gravity.CENTER) return
    attributes.gravity = Gravity.CENTER
    attributes.x = x
    attributes.y = y
    attributes.width = width
    window.attributes = attributes
  }

  private fun popoverFrame(trigger: View): PresentationBounds {
    val region = overlayBounds(trigger, placementInsets)
    val location = IntArray(2).also(trigger::getLocationInWindow)
    val triggerBounds = PresentationBounds(location[0], location[1], location[0] + trigger.width, location[1] + trigger.height)
    return popoverBounds(region, triggerBounds, contentWidth, contentHeight, arrow, mayFlip = placementInsets != null)
  }

  private fun showPopover(trigger: View) {
    val frame = popoverFrame(trigger)
    if (frame.width == 0 || frame.height == 0) return
    popup = anchoredPopover(trigger, content, frame, overlayColor, dark, animatePresentation) {
      val interactive = !dismissing
      popup = null
      dismissing = false
      if (interactive) runCatching { onCancel?.callSync(DismissReason.OVERLAY) }
      restoreContent()
      anchor.post(::updatePresentation)
    }
  }

  private fun close() {
    popup?.let {
      dismissing = true
      it.dismiss()
      return
    }
    val dialog = current ?: return
    if (dismissing) return
    dismissing = true
    val host = fragment
    if (host != null && overlay != null && animatePresentation && anchor.isAttachedToWindow) {
      val leave = motion ?: defaultMotion
      spring.animate(0f, leave.exitDuration, leave.exitDampingRatio) {
        if (dismissing && fragment === host) host.dismissAllowingStateLoss()
      }
      return
    }
    spring.stop()
    host?.dismissAllowingStateLoss() ?: dialog.dismiss()
  }

  /**
   * The custom dialog owns its window and its motion: a full-screen transparent window holds the
   * overlay and the centered panel as siblings. The overlay only fades; the panel fades, scales and
   * rises. Both follow one spring, so they move in step and a close reverses from where they are.
   */
  private fun showCustom(manager: androidx.fragment.app.FragmentManager) {
    val activity = AndroidHost.activity
    val theme = if (dark) android.R.style.Theme_Material_NoActionBar else android.R.style.Theme_Material_Light_NoActionBar
    val dialog = ScrimDialog(activity, theme)
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
    val scrimView = PresentationScrim(dialog.context).apply {
      setOnPress {
        if (dismissOnScrimPress && !dismissing) runCatching { onCancel?.callSync(DismissReason.OVERLAY) }
      }
    }
    overlay = scrimView
    (content.parent as? ViewGroup)?.removeView(content)
    // The overlay fills the whole window, behind the system bars. The panel is centered in the
    // area the bars, the cutout and the keyboard leave free.
    val panel = DialogPanelArea(dialog.context, content).apply {
      preferredWidth = contentWidth
      preferredHeight = contentHeight
      setOnApplyWindowInsetsListener { view, insets ->
        val (left, top, right, bottom) = panelInsets(insets)
        view.setPadding(left, top, right, bottom)
        insets
      }
    }
    panelArea = panel
    val root = FrameLayout(dialog.context).apply {
      addView(scrimView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      addView(panel, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    }
    dialog.setContentView(root)
    dialog.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
      clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
      setWindowAnimations(0)
      // The panel area follows the keyboard through its insets instead of a window resize.
      @Suppress("DEPRECATION")
      setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
      statusBarColor = Color.TRANSPARENT
      navigationBarColor = Color.TRANSPARENT
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        setDecorFitsSystemWindows(false)
      } else {
        @Suppress("DEPRECATION")
        decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
          View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        attributes = attributes.apply {
          layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
      }
    }
    dialog.back = { runCatching { onCancel?.callSync(DismissReason.ESCAPE) } }
    current = dialog
    configureOverlay()
    spring.set(0f)
    val host = KitDialogFragment().apply {
      ownedDialog = dialog
      cancelled = { runCatching { onCancel?.callSync(DismissReason.ESCAPE) } }
      dismissed = {
        spring.stop()
        overlay?.release()
        overlay = null
        panelArea = null
        current = null
        dismissing = false
        fragment = null
        restoreContent()
        anchor.post(::updatePresentation)
      }
    }
    fragment = host
    host.showNow(manager, "nitro-sdk-dialog-" + System.identityHashCode(this))
    animateIn()
  }

  private fun configureOverlay() {
    overlay?.configure(scrim, scrimColor, backdropColor, scrimMaterial, scrimIntensity, current?.window)
    render(spring.value)
  }

  private fun animateIn() {
    val enter = motion ?: defaultMotion
    if (!animatePresentation) spring.set(1f)
    else spring.animate(1f, enter.enterDuration, enter.enterDampingRatio)
  }

  private fun render(progress: Float) {
    overlay?.progress = progress
    if (content.parent === anchor) return
    val shape = motion ?: defaultMotion
    content.alpha = progress.coerceIn(0f, 1f)
    val scale = if (shape.reduced) 1f else shape.scale.toFloat() + (1f - shape.scale.toFloat()) * progress
    content.scaleX = scale
    content.scaleY = scale
    content.translationY = if (shape.reduced) 0f else shape.offset.toFloat() * nativeState.density * (1f - progress)
  }

  private fun restoreContent() {
    content.alpha = 1f
    content.scaleX = 1f
    content.scaleY = 1f
    content.translationY = 0f
    if (content.parent !== anchor) {
      (content.parent as? ViewGroup)?.removeView(content)
      anchor.addView(content)
    }
    val focus = previousFocus
    previousFocus = null
    focus?.post {
      if (focus.isAttachedToWindow && current == null && popup == null && !open) {
        if (!focus.isInTouchMode) focus.requestFocus()
        focus.performAccessibilityAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
      }
    }
  }

  /** Intersect the fold pane with the space left by the bars, display cutout and keyboard. */
  private fun panelInsets(insets: WindowInsets): List<Int> {
    val system = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
      val ime = insets.getInsets(WindowInsets.Type.ime())
      listOf(maxOf(bars.left, ime.left), maxOf(bars.top, ime.top), maxOf(bars.right, ime.right), maxOf(bars.bottom, ime.bottom))
    } else {
      @Suppress("DEPRECATION")
      listOf(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
    }
    val placement = placementInsets ?: return system
    val fold = listOf(placement.left, placement.top, placement.right, placement.bottom)
    return system.zip(fold) { platform, edge -> maxOf(platform, (edge * nativeState.density).roundToInt()) }
  }

  companion object : HybridNativeDialogSpec.Companion {
    private val defaultMotion = PresentationMotion(0.3, 0.86, 0.225, 1.0, 0.96, 8.0, false)

    override fun constructor(): HybridNativeDialog {
      val anchor = DialogAnchor(AndroidHost.context)
      return HybridNativeDialog(anchor, NitroViewGroup(AndroidHost.context), ViewState(anchor))
    }
  }
}
