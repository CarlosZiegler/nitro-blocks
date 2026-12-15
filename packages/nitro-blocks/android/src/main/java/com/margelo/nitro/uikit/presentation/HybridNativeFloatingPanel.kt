package com.margelo.nitro.uikit

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.ViewTreeObserver
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.Frame
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** The hidden view the panel occupies in its React parent. */
private class FloatingPlaceholder(context: Context) : FrameLayout(context)

/**
 * A full-window layer in the activity's decor view. Touches outside the bubble are not taken:
 * they reach the app below, and a press outside the bubble and the anchor is reported once.
 */
@SuppressLint("ViewConstructor")
private class FloatingOverlay(context: Context, val bubble: FloatingBubble) : FrameLayout(context) {
  var interactive = true
  val excluded = Rect()
  var onOutsidePress: (() -> Unit)? = null
  var onEscape: (() -> Boolean)? = null

  init {
    addView(bubble, LayoutParams(0, 0))
    clipChildren = false
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  private fun insideBubble(x: Float, y: Float): Boolean {
    val bounds = RectF(bubble.left.toFloat(), bubble.top.toFloat(), bubble.right.toFloat(), bubble.bottom.toFloat())
    return bounds.contains(x, y)
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      if (interactive && insideBubble(event.x, event.y)) return super.dispatchTouchEvent(event)
      if (!excluded.contains(event.x.roundToInt(), event.y.roundToInt())) post { onOutsidePress?.invoke() }
      return false
    }
    return super.dispatchTouchEvent(event)
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.keyCode == KeyEvent.KEYCODE_ESCAPE && event.action == KeyEvent.ACTION_UP && onEscape?.invoke() == true) return true
    return super.dispatchKeyEvent(event)
  }
}

/** The bubble: fill, border and an optional arrow as one path, with the content inset from the arrow. */
private class FloatingBubble(context: Context) : FrameLayout(context) {
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
  private var outlinePath = Path()
  private val body = RectF()
  var fillColor = Color.WHITE
  var strokeColor: Int? = null
  var radius = 0f

  init {
    setWillNotDraw(false)
    clipChildren = false
    outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(view: View, outline: Outline) {
        outline.setRoundRect(body.left.roundToInt(), body.top.roundToInt(), body.right.roundToInt(), body.bottom.roundToInt(), radius)
      }
    }
  }

  fun shape(path: Path, content: RectF) {
    outlinePath = path
    body.set(content)
    invalidateOutline()
    invalidate()
  }

  override fun onDraw(canvas: Canvas) {
    fill.color = fillColor
    canvas.drawPath(outlinePath, fill)
    strokeColor?.let {
      stroke.color = it
      stroke.strokeWidth = resources.displayMetrics.density
      canvas.drawPath(outlinePath, stroke)
    }
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    for (index in 0 until childCount) {
      val child = getChildAt(index)
      val params = child.layoutParams as LayoutParams
      child.layout(params.leftMargin, params.topMargin, params.leftMargin + child.measuredWidth, params.topMargin + child.measuredHeight)
    }
  }
}

/**
 * Content anchored to another view, drawn in its own layer above the activity: suggestions under
 * a field or a tooltip beside its trigger. See `NativeFloatingPanel.nitro.ts`.
 */
class HybridNativeFloatingPanel private constructor(
  private val placeholder: FloatingPlaceholder,
  private val content: NitroViewGroup,
  override val nativeState: ViewState,
) : HybridNativeFloatingPanelSpec(), NativeView, ViewOperations by nativeState {
  override var open = false
  override var ready = false
  override var anchor: HybridViewSpec? = null
  override var placement = FloatingSide.BOTTOM
  override var flip = true
  override var offset = 4.0
  override var margin = 8.0
  override var avoidKeyboard = true
  override var arrowSize = 0.0
  override var fillColor: Double? = null
  override var strokeColor: Double? = null
  override var bubbleRadius = 12.0
  override var shadow = true
  override var interactive = true
  override var dismissOnOutsidePress = true
  override var accessibilityHidden = false
  override var label: String? = null
  override var motion = FloatingMotion(0.3, 0.86, 0.2, 0.96, 4.0, false)
  override var onGeometry: Callback<(geometry: FloatingGeometry) -> Unit>? = null
  override var onDismiss: Callback<(reason: String) -> Unit>? = null
  override var onSettled: Callback<(visible: Boolean) -> Unit>? = null

  private val density get() = nativeState.density
  private val bubble = FloatingBubble(placeholder.context)
  private val overlay = FloatingOverlay(placeholder.context, bubble)
  private val spring = KitSpring { render(it) }
  private var attached = false
  private var leaving = false
  private var side: FloatingSide? = null
  private var reported: FloatingGeometry? = null
  private val anchorRect = Rect()
  private var scheduled = false
  private val follow = ViewTreeObserver.OnPreDrawListener {
    if (attached) trackAnchor()
    true
  }
  private val layoutChange = ViewTreeObserver.OnGlobalLayoutListener { if (attached || open) schedule() }

  init {
    nativeState.bind(this)
    placeholder.visibility = View.INVISIBLE
    content.tag = nativeState
    placeholder.addView(content)
    overlay.onOutsidePress = {
      if (dismissOnOutsidePress && attached && !leaving) runCatching { onDismiss?.callSync("outside") }
    }
    overlay.onEscape = {
      if (attached && !leaving) {
        runCatching { onDismiss?.callSync("escape") }
        true
      } else false
    }
    placeholder.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { schedule() }
      override fun onViewDetachedFromWindow(view: View) { detach() }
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
    val width = (frame.width * density).roundToInt()
    val height = (frame.height * density).roundToInt()
    val previous = content.layoutParams
    if (previous == null || previous.width != width || previous.height != height) {
      content.layoutParams = FrameLayout.LayoutParams(width, height)
      if (attached) place()
      schedule()
    }
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    schedule()
  }

  override fun snapshot(): String {
    val visible = attached && !leaving
    val scale = density.toDouble()
    return "{\"visible\":$visible,\"side\":\"${side?.name?.lowercase() ?: "none"}\"," +
      "\"x\":${bubble.left / scale},\"y\":${bubble.top / scale},\"width\":${bubble.width / scale}," +
      "\"height\":${bubble.height / scale},\"progress\":${spring.value}," +
      "\"anchorY\":${anchorRect.top / scale},\"anchorBottom\":${anchorRect.bottom / scale}}"
  }

  private fun schedule() {
    if (scheduled) return
    scheduled = true
    placeholder.post {
      scheduled = false
      update()
    }
  }

  private val anchorView: View? get() = anchor?.let { ViewState.of(it).view }

  private val decor: ViewGroup? get() = runCatching { AndroidHost.activity.window.decorView as? ViewGroup }.getOrNull()

  private fun update() {
    val anchor = anchorView
    val decor = decor
    if (!open || !placeholder.isAttachedToWindow || anchor == null || !anchor.isAttachedToWindow || decor == null) {
      close()
      return
    }
    measureAnchor(anchor, decor)
    val geometry = resolveGeometry(anchor, decor)
    if (reported?.let { same(it, geometry) } != true) {
      reported = geometry
      runCatching { onGeometry?.callSync(geometry) }
    }
    val params = content.layoutParams ?: return
    if (!ready || params.width <= 0 || params.height <= 0) return
    style()
    if (!attached) attach(decor)
    else if (leaving) {
      leaving = false
      enter()
    }
    place()
  }

  private fun same(a: FloatingGeometry, b: FloatingGeometry) =
    a.side == b.side && kotlin.math.abs(a.available - b.available) < 0.5 &&
      kotlin.math.abs(a.anchorWidth - b.anchorWidth) < 0.5 && kotlin.math.abs(a.anchorHeight - b.anchorHeight) < 0.5

  private fun measureAnchor(anchor: View, decor: ViewGroup) {
    val anchorLocation = IntArray(2).also(anchor::getLocationInWindow)
    val decorLocation = IntArray(2).also(decor::getLocationInWindow)
    val left = anchorLocation[0] - decorLocation[0]
    val top = anchorLocation[1] - decorLocation[1]
    anchorRect.set(left, top, left + anchor.width, top + anchor.height)
  }

  private fun attach(decor: ViewGroup) {
    attached = true
    leaving = false
    (content.parent as? ViewGroup)?.removeView(content)
    bubble.addView(content, FrameLayout.LayoutParams(content.layoutParams.width, content.layoutParams.height))
    decor.addView(overlay, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    anchorView?.let { anchor ->
      if (anchor.id == View.NO_ID) anchor.id = View.generateViewId()
      // TalkBack reaches the panel right after its anchor, not after the rest of the screen.
      bubble.accessibilityTraversalAfter = anchor.id
    }
    decor.viewTreeObserver.addOnPreDrawListener(follow)
    decor.viewTreeObserver.addOnGlobalLayoutListener(layoutChange)
    spring.set(0f)
    place()
    enter()
  }

  private fun enter() {
    val duration = if (motion.reduced) max(motion.exitDuration, 0.12) else motion.enterDuration
    val damping = if (motion.reduced) 1.0 else motion.enterDampingRatio
    spring.animate(1f, duration, damping) { runCatching { onSettled?.callSync(true) } }
  }

  private fun close() {
    if (!attached) {
      side = null
      reported = null
      return
    }
    if (leaving) return
    leaving = true
    if (!placeholder.isAttachedToWindow || anchorView?.isAttachedToWindow != true) {
      detach()
      return
    }
    spring.animate(0f, motion.exitDuration, 1.0) { if (leaving) detach() }
  }

  private fun detach() {
    spring.stop()
    val wasAttached = attached
    attached = false
    leaving = false
    side = null
    reported = null
    (overlay.parent as? ViewGroup)?.let { parent ->
      parent.viewTreeObserver.removeOnPreDrawListener(follow)
      parent.viewTreeObserver.removeOnGlobalLayoutListener(layoutChange)
      parent.removeView(overlay)
    }
    bubble.alpha = 1f
    bubble.scaleX = 1f
    bubble.scaleY = 1f
    bubble.translationX = 0f
    bubble.translationY = 0f
    if (content.parent !== placeholder) {
      (content.parent as? ViewGroup)?.removeView(content)
      placeholder.addView(content)
    }
    if (wasAttached) runCatching { onSettled?.callSync(false) }
  }

  private fun trackAnchor() {
    val anchor = anchorView
    val decor = overlay.parent as? ViewGroup
    if (anchor == null || decor == null || !anchor.isAttachedToWindow) {
      detach()
      return
    }
    val before = Rect(anchorRect)
    measureAnchor(anchor, decor)
    if (before != anchorRect) {
      if (leaving) place() else schedule()
    }
  }

  // Physical sides: START is left and END is right here.
  private fun physical(side: FloatingSide, rtl: Boolean) = when (side) {
    FloatingSide.START -> if (rtl) FloatingSide.END else FloatingSide.START
    FloatingSide.END -> if (rtl) FloatingSide.START else FloatingSide.END
    else -> side
  }

  private fun opposite(side: FloatingSide) = when (side) {
    FloatingSide.TOP -> FloatingSide.BOTTOM
    FloatingSide.BOTTOM -> FloatingSide.TOP
    FloatingSide.START -> FloatingSide.END
    FloatingSide.END -> FloatingSide.START
  }

  private fun safeArea(decor: ViewGroup): RectF {
    val insets = ViewCompat.getRootWindowInsets(decor)
    val bars = insets?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
    val inset = (margin * density).toFloat()
    val area = RectF(
      (bars?.left ?: 0) + inset, (bars?.top ?: 0) + inset,
      decor.width - (bars?.right ?: 0) - inset, decor.height - (bars?.bottom ?: 0) - inset,
    )
    if (avoidKeyboard) {
      val ime = insets?.getInsets(WindowInsetsCompat.Type.ime())?.bottom ?: 0
      if (ime > 0) area.bottom = min(area.bottom, decor.height - ime - inset)
    }
    return area
  }

  private fun room(side: FloatingSide, area: RectF): Float {
    val gap = ((offset + arrowSize) * density).toFloat()
    return when (side) {
      FloatingSide.TOP -> anchorRect.top - area.top - gap
      FloatingSide.BOTTOM -> area.bottom - anchorRect.bottom - gap
      FloatingSide.START -> anchorRect.left - area.left - gap
      FloatingSide.END -> area.right - anchorRect.right - gap
    }
  }

  private fun resolveGeometry(anchor: View, decor: ViewGroup): FloatingGeometry {
    val area = safeArea(decor)
    val rtl = anchor.layoutDirection == View.LAYOUT_DIRECTION_RTL
    val preferred = physical(placement, rtl)
    val vertical = preferred == FloatingSide.TOP || preferred == FloatingSide.BOTTOM
    val params = content.layoutParams
    val measured = (if (vertical) params?.height else params?.width) ?: 0
    val needed = max(measured, 1).toFloat()
    val current = side
    var chosen = current ?: preferred
    if (current == null) {
      if (flip && room(preferred, area) < needed && room(opposite(preferred), area) > room(preferred, area)) {
        chosen = opposite(preferred)
      }
    } else if (flip && room(chosen, area) < min(needed, 120 * density) && room(opposite(chosen), area) > room(chosen, area)) {
      chosen = opposite(chosen)
    }
    side = chosen
    val logical = if (chosen == FloatingSide.START || chosen == FloatingSide.END) {
      if (rtl) opposite(chosen) else chosen
    } else chosen
    return FloatingGeometry(
      logical,
      max(0f, room(chosen, area)) / density.toDouble(),
      anchorRect.width() / density.toDouble(),
      anchorRect.height() / density.toDouble(),
    )
  }

  private fun style() {
    overlay.interactive = interactive
    bubble.fillColor = fillColor?.let { ViewState.colorToArgb(it) } ?: Color.WHITE
    bubble.strokeColor = strokeColor?.let { ViewState.colorToArgb(it) }
    bubble.radius = (bubbleRadius * density).toFloat()
    bubble.elevation = if (shadow) 8 * density else 0f
    bubble.importantForAccessibility = if (accessibilityHidden) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
    bubble.contentDescription = null
    ViewCompat.setAccessibilityPaneTitle(bubble, label)
  }

  /** Place the bubble beside the anchor inside the safe area; pivot on the point facing the anchor. */
  private fun place() {
    val decor = overlay.parent as? ViewGroup ?: return
    val side = side ?: return
    overlay.excluded.set(anchorRect)
    val area = safeArea(decor)
    val params = content.layoutParams ?: return
    val width = params.width.toFloat()
    val height = params.height.toFloat()
    val arrow = (arrowSize * density).toFloat()
    val gap = (offset * density).toFloat()
    val vertical = side == FloatingSide.TOP || side == FloatingSide.BOTTOM
    val bubbleWidth = if (vertical) width else width + arrow
    val bubbleHeight = if (vertical) height + arrow else height
    var x = 0f
    var y = 0f
    when (side) {
      FloatingSide.BOTTOM -> y = anchorRect.bottom + gap
      FloatingSide.TOP -> y = anchorRect.top - gap - bubbleHeight
      FloatingSide.START -> x = anchorRect.left - gap - bubbleWidth
      FloatingSide.END -> x = anchorRect.right + gap
    }
    if (vertical) x = clamp(anchorRect.exactCenterX() - bubbleWidth / 2, area.left, area.right - bubbleWidth)
    else y = clamp(anchorRect.exactCenterY() - bubbleHeight / 2, area.top, area.bottom - bubbleHeight)
    val radius = (bubbleRadius * density).toFloat()
    val along = if (vertical) anchorRect.exactCenterX() - x else anchorRect.exactCenterY() - y
    val length = if (vertical) bubbleWidth else bubbleHeight
    val tip = clamp(along, radius + arrow, length - radius - arrow)
    val contentLeft = if (side == FloatingSide.END) arrow else 0f
    val contentTop = if (side == FloatingSide.BOTTOM) arrow else 0f
    val pivotX: Float
    val pivotY: Float
    when (side) {
      FloatingSide.BOTTOM -> { pivotX = tip; pivotY = 0f }
      FloatingSide.TOP -> { pivotX = tip; pivotY = bubbleHeight }
      FloatingSide.END -> { pivotX = 0f; pivotY = tip }
      FloatingSide.START -> { pivotX = bubbleWidth; pivotY = tip }
    }
    val bubbleParams = bubble.layoutParams as FrameLayout.LayoutParams
    val pixelWidth = bubbleWidth.roundToInt()
    val pixelHeight = bubbleHeight.roundToInt()
    val left = x.roundToInt()
    val top = y.roundToInt()
    // Updating layout params requests another global layout, which schedules place() again.
    if (bubbleParams.width != pixelWidth || bubbleParams.height != pixelHeight ||
        bubbleParams.leftMargin != left || bubbleParams.topMargin != top) {
      bubbleParams.width = pixelWidth
      bubbleParams.height = pixelHeight
      // Physical placement: the overlay is laid out left to right whatever the layout direction.
      bubbleParams.gravity = Gravity.TOP or Gravity.LEFT
      bubbleParams.leftMargin = left
      bubbleParams.topMargin = top
      bubble.layoutParams = bubbleParams
    }
    val contentParams = content.layoutParams as FrameLayout.LayoutParams
    val contentInsetLeft = contentLeft.roundToInt()
    val contentInsetTop = contentTop.roundToInt()
    if (contentParams.leftMargin != contentInsetLeft || contentParams.topMargin != contentInsetTop) {
      contentParams.leftMargin = contentInsetLeft
      contentParams.topMargin = contentInsetTop
      content.layoutParams = contentParams
    }
    bubble.pivotX = pivotX
    bubble.pivotY = pivotY
    val body = RectF(contentLeft, contentTop, contentLeft + width, contentTop + height)
    bubble.shape(bubblePath(body, side, tip, arrow, radius), body)
  }

  private fun clamp(value: Float, low: Float, high: Float) = if (high < low) low else min(max(value, low), high)

  private fun bubblePath(body: RectF, side: FloatingSide, tip: Float, arrow: Float, radius: Float): Path {
    val path = Path()
    val corner = min(radius, min(body.width(), body.height()) / 2)
    path.addRoundRect(body, corner, corner, Path.Direction.CW)
    if (arrow <= 0f) return path
    val triangle = Path()
    when (side) {
      FloatingSide.BOTTOM -> {
        triangle.moveTo(tip - arrow, body.top + 1); triangle.quadTo(tip, body.top - arrow * 1.15f, tip + arrow, body.top + 1)
      }
      FloatingSide.TOP -> {
        triangle.moveTo(tip - arrow, body.bottom - 1); triangle.quadTo(tip, body.bottom + arrow * 1.15f, tip + arrow, body.bottom - 1)
      }
      FloatingSide.END -> {
        triangle.moveTo(body.left + 1, tip - arrow); triangle.quadTo(body.left - arrow * 1.15f, tip, body.left + 1, tip + arrow)
      }
      FloatingSide.START -> {
        triangle.moveTo(body.right - 1, tip - arrow); triangle.quadTo(body.right + arrow * 1.15f, tip, body.right - 1, tip + arrow)
      }
    }
    triangle.close()
    path.op(triangle, Path.Op.UNION)
    return path
  }

  /** 0 is hidden at the anchor, 1 at rest: a fade, a scale from the anchor and a short travel. */
  private fun render(progress: Float) {
    val shown = progress.coerceIn(0f, 1f)
    bubble.alpha = shown
    val side = side
    if (motion.reduced || side == null) {
      bubble.scaleX = 1f; bubble.scaleY = 1f; bubble.translationX = 0f; bubble.translationY = 0f
      return
    }
    val scale = motion.scale.toFloat() + (1 - motion.scale.toFloat()) * progress
    val distance = (motion.travel * density).toFloat() * (1 - progress)
    bubble.scaleX = scale
    bubble.scaleY = scale
    bubble.translationX = when (side) { FloatingSide.END -> -distance; FloatingSide.START -> distance; else -> 0f }
    bubble.translationY = when (side) { FloatingSide.BOTTOM -> -distance; FloatingSide.TOP -> distance; else -> 0f }
  }

  companion object : HybridNativeFloatingPanelSpec.Companion {
    override fun constructor(): HybridNativeFloatingPanel {
      val placeholder = FloatingPlaceholder(AndroidHost.context)
      return HybridNativeFloatingPanel(placeholder, NitroViewGroup(AndroidHost.context), ViewState(placeholder))
    }
  }
}
