package com.margelo.nitro.uikit

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import android.transition.ChangeBounds
import android.transition.TransitionManager
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import androidx.core.view.ViewCompat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.Frame
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** The drawer's panel: a plain container that `HybridNativeDrawer` recognizes among its children. */
class HybridNativeDrawerPanel private constructor(
  view: NitroViewGroup,
  override val nativeState: ViewState,
) : HybridNativeDrawerPanelSpec(), NativeView, ViewOperations by nativeState {
  init {
    nativeState.bind(this)
    view.clipChildren = true
  }

  companion object : HybridNativeDrawerPanelSpec.Companion {
    override fun constructor(): HybridNativeDrawerPanel {
      val view = NitroViewGroup(AndroidHost.context)
      return HybridNativeDrawerPanel(view, ViewState(view))
    }
  }
}

/** The layer that holds the panel. It covers the drawer and only takes touches on the panel. */
private class DrawerPanelLayer(context: Context) : NitroViewGroup(context) {
  var panel: View? = null

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    val panel = panel ?: return false
    if (event.actionMasked == MotionEvent.ACTION_DOWN &&
      (event.x < panel.left || event.x > panel.right || event.y < panel.top || event.y > panel.bottom)) return false
    return super.dispatchTouchEvent(event)
  }
}

/** Lays out its three layers over its whole size and recognizes the drawer's drags. */
private class DrawerRoot(context: Context) : FrameLayout(context) {
  lateinit var drawer: HybridNativeDrawer
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f
  private var candidate = false
  private var dragging = false
  private var velocity: VelocityTracker? = null

  init {
    clipChildren = true
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        dragging = false
        candidate = drawer.canBeginDrag(event.x)
      }
      MotionEvent.ACTION_MOVE -> if (candidate && !dragging) beginIfDragging(event)
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> candidate = false
    }
    return dragging
  }

  private fun beginIfDragging(event: MotionEvent) {
    val dx = event.x - downX
    val dy = event.y - downY
    if (abs(dx) > slop && abs(dx) > abs(dy) * 1.2f && drawer.isTowardDrag(dx)) {
      dragging = true
      downX = event.x
      parent?.requestDisallowInterceptTouchEvent(true)
      drawer.beginDrag()
    }
  }

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    track(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> return candidate
      MotionEvent.ACTION_MOVE -> {
        if (!dragging && candidate) beginIfDragging(event)
        if (dragging) drawer.drag((event.x - downX) / resources.displayMetrics.density)
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        if (dragging) {
          velocity?.computeCurrentVelocity(1000)
          val speed = (velocity?.xVelocity ?: 0f) / resources.displayMetrics.density
          drawer.endDrag(speed, event.actionMasked == MotionEvent.ACTION_UP)
        }
        dragging = false
        candidate = false
        velocity?.recycle()
        velocity = null
      }
    }
    return dragging || candidate
  }

  private fun track(event: MotionEvent) {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      velocity?.recycle()
      velocity = VelocityTracker.obtain()
    }
    velocity?.addMovement(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.keyCode == KeyEvent.KEYCODE_ESCAPE && event.action == KeyEvent.ACTION_UP && drawer.escape()) return true
    return super.dispatchKeyEvent(event)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    if (::drawer.isInitialized) drawer.render()
  }
}

/**
 * A side panel over (modal) or beside (dismissible, permanent) the content. One progress value
 * drives the panel's slide and the scrim's fade; the scrim never moves. Gestures, Escape and back
 * ask React through `onOpenRequest`, and the host follows `open`.
 */
class HybridNativeDrawer private constructor(
  private val root: DrawerRoot,
  override val nativeState: ViewState,
) : HybridNativeDrawerSpec(), NativeView, ViewOperations by nativeState {
  private val contentLayer = NitroViewGroup(root.context)
  private val scrim = View(root.context)
  private val panelLayer = DrawerPanelLayer(root.context)
  private val density get() = nativeState.density

  override var open = false
  override var mode = DrawerMode.MODAL
  override var side = DrawerSide.START
  override var swipeToOpen = true
  override var edgeWidth = 24.0
  override var swipeToClose = true
  override var scrimColor: Double? = null
  override var dismissOnScrimPress = true
  override var label = ""
  override var motion = DrawerMotion(0.3, 0.86, 0.24, false)
  override var revision = 0.0
  override var onOpenRequest: Callback<(open: Boolean, reason: String) -> Unit>? = null
  override var onEdge: Callback<(right: Boolean) -> Unit>? = null

  private val spring = KitSpring { render() }
  private var appliedOpen: Boolean? = null
  private var appliedRevision = 0.0
  private var target = false
  private var dragging = false
  private var dragStart = 0f
  private var fading = false
  private var right: Boolean? = null
  private var modalShown = false
  private val back = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      request(false, "escape")
    }
  }

  init {
    nativeState.bind(this)
    root.drawer = this
    for (layer in listOf(contentLayer, panelLayer)) layer.tag = nativeState
    scrim.visibility = View.GONE
    scrim.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    scrim.setOnClickListener {
      if (dismissOnScrimPress && target && mode == DrawerMode.MODAL) request(false, "overlay")
    }
    panelLayer.visibility = View.INVISIBLE
    val fill = FrameLayout.LayoutParams.MATCH_PARENT
    root.addView(contentLayer, FrameLayout.LayoutParams(fill, fill))
    root.addView(scrim, FrameLayout.LayoutParams(fill, fill))
    root.addView(panelLayer, FrameLayout.LayoutParams(fill, fill))
    root.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { updateBack() }
      override fun onViewDetachedFromWindow(view: View) {
        back.remove()
        spring.stop()
      }
    })
  }

  // Children: the panel goes to the panel layer, everything else to the content layer.

  private fun layerFor(child: HybridViewSpec): ViewGroup = if (child is HybridNativeDrawerPanel) panelLayer else contentLayer

  override fun appendChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    val layer = layerFor(child)
    layer.addView(state.view)
    if (layer === panelLayer) panelLayer.panel = state.view
    state.parentReference = this
  }

  override fun insertBefore(child: HybridViewSpec, beforeChild: HybridViewSpec) {
    if (child === beforeChild) return
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    val layer = layerFor(child)
    val index = layer.indexOfChild(ViewState.of(beforeChild).view)
    if (index >= 0) layer.addView(state.view, index) else layer.addView(state.view)
    if (layer === panelLayer) panelLayer.panel = state.view
    state.parentReference = this
  }

  override fun removeChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    if (panelLayer.panel === state.view) panelLayer.panel = null
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    state.parentReference = null
  }

  override fun setFrame(frame: Frame) {
    nativeState.setFrame(frame)
    render()
  }

  override fun snapshot(): String {
    val edge = if (right == true) "right" else "left"
    val modal = contentLayer.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    return "{\"progress\":${spring.value},\"target\":$target,\"edge\":\"$edge\",\"mode\":\"${mode.name.lowercase()}\"," +
      "\"dragging\":$dragging,\"modal\":$modal,\"scrim\":${scrim.alpha}}"
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    val rtl = root.layoutDirection == View.LAYOUT_DIRECTION_RTL
    val opensRight = (side == DrawerSide.END) != rtl
    if (right != opensRight) {
      right = opensRight
      runCatching { onEdge?.callSync(opensRight) }
    }
    scrim.setBackgroundColor(scrimColor?.let { ViewState.colorToArgb(it) } ?: Color.TRANSPARENT)
    ViewCompat.setAccessibilityPaneTitle(panelLayer, label.ifEmpty { null })

    val wanted = mode == DrawerMode.PERMANENT || open
    val first = appliedOpen == null
    val changed = appliedOpen != wanted || appliedRevision != revision
    appliedOpen = wanted
    appliedRevision = revision
    if (dragging) return
    if (first || !root.isAttachedToWindow) {
      target = wanted
      spring.set(if (wanted) 1f else 0f)
      updateAccessibility()
      return
    }
    if (target != wanted) move(wanted, null, false)
    else if (changed && !spring.isRunning && spring.value != (if (wanted) 1f else 0f)) move(wanted, null, false)
  }

  private fun move(open: Boolean, velocity: Float?, fromGesture: Boolean) {
    target = open
    updateAccessibility()
    val end = if (open) 1f else 0f
    if (mode == DrawerMode.DISMISSIBLE && !fromGesture && !motion.reduced && root.isAttachedToWindow) {
      // The content resizes: let a bounds transition animate the next layout pass.
      (root.rootView as? ViewGroup)?.let { screen ->
        val duration = if (open) motion.enterDuration else motion.exitDuration
        TransitionManager.beginDelayedTransition(screen, ChangeBounds().setDuration((duration * 1000).toLong()))
      }
    }
    fading = motion.reduced && !fromGesture
    if (!root.isAttachedToWindow) {
      spring.set(end)
      return
    }
    when {
      fading -> spring.animate(end, max(motion.exitDuration, 0.15), 1.0)
      open -> spring.animate(end, motion.enterDuration, motion.enterDampingRatio, velocity)
      else -> spring.animate(end, motion.exitDuration, 1.0, velocity)
    }
  }

  private fun request(open: Boolean, reason: String) {
    runCatching { onOpenRequest?.callSync(open, reason) }
  }

  internal fun escape(): Boolean {
    if (!target || mode == DrawerMode.PERMANENT) return false
    request(false, "escape")
    return true
  }

  // Rendering

  private val panelWidth: Float get() = panelLayer.panel?.width?.toFloat() ?: 0f

  internal fun render() {
    val progress = spring.value
    val shown = progress.coerceIn(0f, 1f)
    val width = panelWidth
    val opensRight = right == true
    val panelX = panelLayer.panel?.left?.toFloat() ?: 0f
    val rest = (if (opensRight) root.width - width else 0f) - panelX
    val away = if (opensRight) width + 24 * density else -(width + 24 * density)
    val visible = shown > 0.001f || dragging
    panelLayer.visibility = if (visible) View.VISIBLE else View.INVISIBLE
    if (fading) {
      panelLayer.translationX = rest
      panelLayer.alpha = shown
    } else {
      panelLayer.translationX = rest + (1 - min(progress, 1f)) * away
      panelLayer.alpha = 1f
    }
    val modal = mode == DrawerMode.MODAL
    scrim.visibility = if (modal && visible) View.VISIBLE else View.GONE
    scrim.alpha = if (modal) shown else 0f
    panelLayer.panel?.elevation = if (modal) 12 * density * shown else 0f
    updateGestureExclusion(visible && modal)
  }

  private fun updateGestureExclusion(active: Boolean) {
    if (Build.VERSION.SDK_INT < 29) return
    val panel = panelLayer.panel
    // While the modal panel shows, a drag on it closes it instead of starting the system back.
    panelLayer.systemGestureExclusionRects = if (active && panel != null) {
      listOf(Rect(panel.left, panel.top, panel.right, panel.bottom))
    } else emptyList()
  }

  // Accessibility

  private fun updateBack() {
    back.remove()
    if (mode != DrawerMode.MODAL || !target || !root.isAttachedToWindow) return
    // Register when opening so the drawer takes Back before the navigation stack behind it.
    val dispatcher = root.findViewTreeOnBackPressedDispatcherOwner()?.onBackPressedDispatcher
      ?: runCatching { AndroidHost.activity.onBackPressedDispatcher }.getOrNull()
    dispatcher?.addCallback(back)
  }

  private fun updateAccessibility() {
    val modal = mode == DrawerMode.MODAL && target
    contentLayer.importantForAccessibility = if (modal) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
    contentLayer.descendantFocusability = if (modal) ViewGroup.FOCUS_BLOCK_DESCENDANTS else ViewGroup.FOCUS_AFTER_DESCENDANTS
    if (modal == modalShown) return
    modalShown = modal
    updateBack()
    if (modal) {
      contentLayer.findFocus()?.clearFocus()
      panelLayer.post { panelLayer.panel?.requestFocus() }
    }
  }

  // Drags, called by the root view.

  internal fun canBeginDrag(x: Float): Boolean {
    if (mode != DrawerMode.MODAL || panelLayer.panel == null) return false
    if (target) return swipeToClose
    if (!swipeToOpen) return false
    val edge = (edgeWidth * density).toFloat()
    return if (right == true) x >= root.width - edge else x <= edge
  }

  internal fun isTowardDrag(dx: Float): Boolean {
    val towardOpen = if (right == true) dx < 0 else dx > 0
    return if (target) !towardOpen else towardOpen
  }

  internal fun beginDrag() {
    dragging = true
    fading = false
    dragStart = spring.value.coerceIn(0f, 1f)
    spring.set(dragStart)
  }

  internal fun drag(dxPoints: Float) {
    val width = max(panelWidth / density, 1f)
    val direction = if (right == true) -1f else 1f
    spring.set((dragStart + dxPoints * direction / width).coerceIn(0f, 1f))
  }

  internal fun endDrag(velocityPoints: Float, completed: Boolean) {
    dragging = false
    val width = max(panelWidth / density, 1f)
    val direction = if (right == true) -1f else 1f
    val speed = velocityPoints * direction / width
    // Project where a flick would come to rest, so a quick short swipe still commits.
    val projected = spring.value + speed * 0.18f
    val open = if (completed) projected > 0.5f else dragStart > 0.5f
    val wasOpen = target
    move(open, speed, true)
    if (open != wasOpen || open != (appliedOpen ?: false)) request(open, "swipe")
  }

  companion object : HybridNativeDrawerSpec.Companion {
    override fun constructor(): HybridNativeDrawer {
      val root = DrawerRoot(AndroidHost.context)
      return HybridNativeDrawer(root, ViewState(root))
    }
  }
}
