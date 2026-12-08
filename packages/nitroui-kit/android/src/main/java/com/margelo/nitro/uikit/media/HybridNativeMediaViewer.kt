package com.margelo.nitro.uikit

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.ColorDrawable
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.FrameLayout
import android.widget.ImageView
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
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** A full-screen window without its own animations: the viewer animates itself. */
private class ViewerDialog(activity: Activity, val onBack: () -> Unit) :
  Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar_Fullscreen) {
  @Deprecated("Dialog routes the back gesture here on every API level the kit supports.")
  override fun onBackPressed() {
    onBack()
  }
}

/** Where things are on screen while a transition runs; everything interpolates from 0 to 1. */
private data class ViewerTransition(
  val flies: Boolean,
  val fromFrame: RectF,
  val toFrame: RectF,
  val fromRadius: Float,
  val toRadius: Float,
  val fromScrim: Float,
  val toScrim: Float,
  val fromChrome: Float,
  val toChrome: Float,
  val fromStage: Float,
  val toStage: Float,
  val fromScale: Float,
  val toScale: Float,
  /**
   * Explicit flight alpha endpoints: moving transitions stay opaque at 1→1, still fades
   * (reduced motion or a flight waiting for the bitmap) animate from a named value. Keeping
   * them explicit lets an interruption resume from the current opacity.
   */
  val fromFlightAlpha: Float,
  val toFlightAlpha: Float,
  val opening: Boolean,
)

/**
 * The presented layer: a scrim that only fades, the React content (stage first, chrome after) and
 * the image that flies between the thumbnail and the stage. A vertical drag on an unzoomed image
 * moves the stage and fades the scrim by the distance.
 */
internal class ViewerFrame(context: Context, content: ViewGroup) : FrameLayout(context) {
  private var presentedContent: ViewGroup? = content
  enum class Phase { CLOSED, OPENING, OPEN, DRAGGING, CLOSING }

  val scrim = View(context)
  val flight = ImageView(context)
  var phase = Phase.CLOSED
  var reducedMotion = false
    set(value) {
      field = value
      if (value && dragReturn != null) {
        spring.set(1f)
        dragReturn = null
      }
    }
  var springDuration = 0.45
  var springDamping = 1.0
  var currentImageStatus = ""
    set(value) {
      field = value
      if (value == "error" && currentZoom() === previewZoom) clearPreview()
    }
  var source: () -> View? = { null }
  var onDismissRequest: ((ViewerDismissReason) -> Unit)? = null
  var onPresented: (() -> Unit)? = null
  var onDismissed: (() -> Unit)? = null

  private data class DragPose(val x: Float, val y: Float, val scale: Float, val scrim: Float, val chrome: Float)

  private var transition: ViewerTransition? = null
  private var dragReturn: DragPose? = null
  private var dragOffsetX = 0f
  private var dragOffsetY = 0f
  private var multiTouch = false
  private var hiddenSource: Pair<View, Float>? = null
  private var closingSource: View? = null
  private var reopenAfterClose = false
  private var flightRadius = 0f
  /** Last flight rectangle. FrameLayout lays the flight out at 0×0 from its layout params. */
  private var placedFlight: Rect? = null
  private var previewZoom: ZoomImageView? = null
  private val spring = MediaSpring { render(it) }
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private var downX = 0f
  private var downY = 0f
  private var dragging = false
  private var velocityTracker: VelocityTracker? = null

  init {
    scrim.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    scrim.alpha = 0f
    addView(scrim, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(content)
    flight.scaleType = ImageView.ScaleType.CENTER_CROP
    flight.visibility = INVISIBLE
    flight.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    flight.clipToOutline = true
    flight.outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(view: View, outline: Outline) {
        outline.setRoundRect(0, 0, view.width, view.height, flightRadius)
      }
    }
    addView(flight, LayoutParams(0, 0))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    placedFlight?.let { flight.layout(it.left, it.top, it.right, it.bottom) }
  }

  /** Hide the settled image and chrome so a draw before the flight cannot show them. */
  fun concealSettledContent() {
    stage?.alpha = 0f
    for (bar in chrome) bar.alpha = 0f
    scrim.alpha = 0f
  }

  private val stage: View? get() = presentedContent?.getChildAt(0)
  private val chrome: List<View>
    get() = presentedContent?.let { content -> (1 until content.childCount).map(content::getChildAt) }.orEmpty()

  // Finding views

  private fun currentZoom(): ZoomImageView? {
    val root = stage ?: return null
    var best: ZoomImageView? = null
    var bestDistance = Float.MAX_VALUE
    val queue = ArrayDeque<View>().apply { add(root) }
    while (queue.isNotEmpty()) {
      val next = queue.removeFirst()
      if (next is ZoomImageView && next.isAttachedToWindow) {
        val rect = rectInFrame(next, RectF(0f, 0f, next.width.toFloat(), next.height.toFloat()))
        val distance = abs(rect.centerX() - width / 2f)
        if (distance < bestDistance) {
          best = next
          bestDistance = distance
        }
        continue
      }
      if (next is ViewGroup) for (index in 0 until next.childCount) queue.add(next.getChildAt(index))
    }
    return best
  }

  /** A rectangle in `view`'s coordinates mapped into this frame, through every transform on the way. */
  private fun rectInFrame(view: View, rect: RectF): RectF {
    val matrix = Matrix()
    var current: View = view
    while (current !== this) {
      matrix.postConcat(current.matrix)
      matrix.postTranslate(current.left.toFloat(), current.top.toFloat())
      val parent = current.parent as? View ?: break
      matrix.postTranslate(-parent.scrollX.toFloat(), -parent.scrollY.toFloat())
      current = parent
    }
    val mapped = RectF(rect)
    matrix.mapRect(mapped)
    return mapped
  }

  /** The thumbnail's frame in this window, when it is on screen. */
  private fun sourceFrame(source: View?): RectF? {
    if (source == null || !source.isAttachedToWindow || !source.isShown || source.width <= 1) return null
    val location = IntArray(2)
    source.getLocationOnScreen(location)
    val own = IntArray(2)
    getLocationOnScreen(own)
    val left = (location[0] - own[0]).toFloat()
    val top = (location[1] - own[1]).toFloat()
    val frame = RectF(left, top, left + source.width * source.scaleX, top + source.height * source.scaleY)
    return if (RectF.intersects(frame, RectF(0f, 0f, width.toFloat(), height.toFloat()))) frame else null
  }

  private fun imageOf(source: View): Bitmap? {
    val queue = ArrayDeque<View>().apply { add(source) }
    while (queue.isNotEmpty()) {
      val next = queue.removeFirst()
      if (next is ImageView) (next.drawable as? BitmapDrawable)?.bitmap?.let { return it }
      if (next is ViewGroup) for (index in 0 until next.childCount) queue.add(next.getChildAt(index))
    }
    if (source.width <= 0 || source.height <= 0) return null
    val bitmap = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
    source.draw(Canvas(bitmap))
    return bitmap
  }

  private fun cornerRadius(source: View?): Float {
    val state = source?.tag as? ViewState ?: return 0f
    return (state.cornerRadius * state.density).toFloat()
  }

  private fun landingFrame(imageWidth: Int, imageHeight: Int): RectF {
    val zoom = currentZoom()?.takeIf { it.width > 1 && it.height > 1 }
    if (zoom?.displayedBitmap != null) return rectInFrame(zoom, zoom.displayedRect())
    // The React stage can be smaller than the dialog. Use its bounds even when the pager
    // hasn't laid out the native zoom view yet.
    val viewport = zoom ?: stage?.takeIf { it.width > 1 && it.height > 1 } ?: presentedContent
    val viewportWidth = viewport?.width?.takeIf { it > 1 } ?: viewport?.layoutParams?.width?.takeIf { it > 1 } ?: width
    val viewportHeight = viewport?.height?.takeIf { it > 1 } ?: viewport?.layoutParams?.height?.takeIf { it > 1 } ?: height
    val boxWidth = viewportWidth.toFloat()
    val boxHeight = viewportHeight.toFloat()
    if (imageWidth <= 0 || imageHeight <= 0) return RectF(0f, 0f, boxWidth, boxHeight)
    val scale = min(boxWidth / imageWidth, boxHeight / imageHeight)
    val fittedWidth = imageWidth * scale
    val fittedHeight = imageHeight * scale
    val left = (boxWidth - fittedWidth) / 2f
    val top = (boxHeight - fittedHeight) / 2f
    val fitted = RectF(left, top, left + fittedWidth, top + fittedHeight)
    return if (viewport == null) fitted else rectInFrame(viewport, fitted)
  }

  // Transitions

  fun open() {
    when (phase) {
      Phase.OPEN, Phase.OPENING, Phase.DRAGGING -> return
      Phase.CLOSING -> {
        // Reversing can reuse the flight only for the same thumbnail.
        reopenAfterClose = closingSource !== source()
        if (!reopenAfterClose) reverse(opening = true)
        return
      }
      Phase.CLOSED -> Unit
    }
    phase = Phase.OPENING
    val thumbnail = source()
    val image = thumbnail?.let(::imageOf)
    val sourceRect = sourceFrame(thumbnail)
    if (thumbnail != null && image != null && (reducedMotion || sourceRect != null)) {
      val fitted = landingFrame(image.width, image.height)
      val fromFrame = if (reducedMotion) fitted else sourceRect!!
      flight.setImageBitmap(image)
      flight.alpha = if (reducedMotion) 0f else 1f
      if (!reducedMotion) {
        hide(thumbnail)
      } else {
        // The still snapshot sits on the fitted frame, not on the thumbnail. Hiding the source
        // would leave a hole in the gallery for the whole fade.
        thumbnail.animate().cancel()
        thumbnail.alpha = 1f
      }
      begin(
        ViewerTransition(
          flies = true, fromFrame = fromFrame, toFrame = fitted,
          fromRadius = if (reducedMotion) 0f else cornerRadius(thumbnail), toRadius = 0f,
          fromScrim = 0f, toScrim = 1f, fromChrome = 0f, toChrome = 1f,
          fromStage = 0f, toStage = 0f, fromScale = 1f, toScale = 1f,
          fromFlightAlpha = if (reducedMotion) 0f else 1f, toFlightAlpha = 1f, opening = true,
        ),
        0f,
      )
    } else {
      begin(
        ViewerTransition(
          flies = false, fromFrame = RectF(), toFrame = RectF(), fromRadius = 0f, toRadius = 0f,
          fromScrim = 0f, toScrim = 1f, fromChrome = 0f, toChrome = 1f,
          fromStage = 0f, toStage = 1f, fromScale = if (reducedMotion) 1f else 0.96f, toScale = 1f,
          fromFlightAlpha = 1f, toFlightAlpha = 1f, opening = true,
        ),
        0f,
      )
    }
  }

  fun close(velocity: Float = 0f) {
    reopenAfterClose = false
    when (phase) {
      Phase.CLOSED, Phase.CLOSING -> return
      Phase.OPENING -> {
        closingSource = hiddenSource?.first ?: source()
        reverse(opening = false)
        return
      }
      Phase.OPEN, Phase.DRAGGING -> Unit
    }
    stopDragReturn()
    dragging = false
    phase = Phase.CLOSING
    val scrimNow = scrim.alpha
    val chromeNow = chrome.firstOrNull()?.alpha ?: 1f
    val thumbnail = source()
    closingSource = thumbnail
    val target = if (reducedMotion) null else sourceFrame(thumbnail)
    val zoom = currentZoom()
    val image = zoom?.displayedBitmap
    if (zoom != null && image != null && target != null) {
      val from = rectInFrame(zoom, zoom.displayedRect())
      flight.setImageBitmap(image)
      flight.alpha = 1f
      stage?.alpha = 0f
      resetStage()
      hide(thumbnail)
      val distance = max(hypot(from.centerX() - target.centerX(), from.centerY() - target.centerY()), 1f)
      begin(
        ViewerTransition(
          flies = true, fromFrame = from, toFrame = target, fromRadius = 0f, toRadius = cornerRadius(thumbnail),
          fromScrim = scrimNow, toScrim = 0f, fromChrome = chromeNow, toChrome = 0f,
          fromStage = 0f, toStage = 0f, fromScale = 1f, toScale = 1f,
          fromFlightAlpha = 1f, toFlightAlpha = 1f, opening = false,
        ),
        velocity / distance,
      )
    } else {
      val scale = stage?.scaleY ?: 1f
      begin(
        ViewerTransition(
          flies = false, fromFrame = RectF(), toFrame = RectF(), fromRadius = 0f, toRadius = 0f,
          fromScrim = scrimNow, toScrim = 0f, fromChrome = chromeNow, toChrome = 0f,
          fromStage = stage?.alpha ?: 1f, toStage = 0f, fromScale = scale,
          toScale = if (reducedMotion) scale else scale * 0.94f,
          fromFlightAlpha = 1f, toFlightAlpha = 1f, opening = false,
        ),
        0f,
      )
    }
  }

  private fun reverse(opening: Boolean) {
    val current = transition ?: return
    phase = if (opening) Phase.OPENING else Phase.CLOSING
    val placed = placedFlight
    val frame = if (placed != null) RectF(placed.left.toFloat(), placed.top.toFloat(), placed.right.toFloat(), placed.bottom.toFloat())
      else RectF(flight.left.toFloat(), flight.top.toFloat(), flight.right.toFloat(), flight.bottom.toFloat())
    val scrimNow = scrim.alpha
    val chromeNow = chrome.firstOrNull()?.alpha ?: 0f
    val flightAlpha = flight.alpha
    if (current.flies) {
      val wasStill = current.fromFrame == current.toFrame
      if (wasStill) {
        // The open was a still fade (reduced motion). Resume the fade in place from the current
        // flight opacity instead of starting a shared-element travel.
        begin(
          ViewerTransition(
            flies = true, fromFrame = frame, toFrame = frame, fromRadius = flightRadius, toRadius = flightRadius,
            fromScrim = scrimNow, toScrim = if (opening) 1f else 0f, fromChrome = chromeNow,
            toChrome = if (opening) 1f else 0f, fromStage = 0f, toStage = 0f, fromScale = 1f, toScale = 1f,
            fromFlightAlpha = flightAlpha, toFlightAlpha = if (opening) 1f else 0f, opening = opening,
          ),
          0f,
        )
      } else {
        val target = if (opening) {
          val drawable = flight.drawable
          landingFrame(drawable?.intrinsicWidth ?: width, drawable?.intrinsicHeight ?: height)
        } else sourceFrame(source()) ?: current.fromFrame
        begin(
          ViewerTransition(
            flies = true, fromFrame = frame, toFrame = target, fromRadius = flightRadius,
            toRadius = if (opening) 0f else current.fromRadius, fromScrim = scrimNow,
            toScrim = if (opening) 1f else 0f, fromChrome = chromeNow, toChrome = if (opening) 1f else 0f,
            fromStage = 0f, toStage = 0f, fromScale = 1f, toScale = 1f,
            fromFlightAlpha = flightAlpha, toFlightAlpha = flightAlpha, opening = opening,
          ),
          0f,
        )
      }
    } else {
      val stageAlpha = stage?.alpha ?: 0f
      val scale = stage?.scaleY ?: 1f
      begin(
        ViewerTransition(
          flies = false, fromFrame = RectF(), toFrame = RectF(), fromRadius = 0f, toRadius = 0f,
          fromScrim = scrimNow, toScrim = if (opening) 1f else 0f, fromChrome = chromeNow,
          toChrome = if (opening) 1f else 0f, fromStage = stageAlpha, toStage = if (opening) 1f else 0f,
          fromScale = scale, toScale = if (opening) 1f else scale,
          fromFlightAlpha = 1f, toFlightAlpha = 1f, opening = opening,
        ),
        0f,
      )
    }
  }

  private fun begin(next: ViewerTransition, velocity: Float) {
    transition = next
    flight.visibility = if (next.flies) VISIBLE else INVISIBLE
    render(0f)
    val duration = if (next.opening) springDuration else springDuration * 0.8
    val damping = if (next.opening) springDamping else max(springDamping, 1.0)
    spring.animate(
      from = 0f, to = 1f, velocity = velocity, duration = if (reducedMotion) min(duration, 0.25) else duration,
      dampingRatio = damping,
    ) { arrived() }
  }

  private fun mix(a: Float, b: Float, t: Float) = a + (b - a) * t

  private fun render(progress: Float) {
    dragReturn?.let { from ->
      val t = progress.coerceIn(0f, 1f)
      applyDragPose(DragPose(mix(from.x, 0f, t), mix(from.y, 0f, t),
        mix(from.scale, 1f, t), mix(from.scrim, 1f, t), mix(from.chrome, 1f, t)))
      return
    }
    val current = transition ?: return
    val clamped = progress.coerceIn(0f, 1f)
    scrim.alpha = mix(current.fromScrim, current.toScrim, clamped)
    for (bar in chrome) bar.alpha = mix(current.fromChrome, current.toChrome, clamped)
    if (current.flies) {
      val left = mix(current.fromFrame.left, current.toFrame.left, progress)
      val top = mix(current.fromFrame.top, current.toFrame.top, progress)
      val right = mix(current.fromFrame.right, current.toFrame.right, progress)
      val bottom = mix(current.fromFrame.bottom, current.toFrame.bottom, progress)
      val width = max((right - left).roundToInt(), 1)
      val height = max((bottom - top).roundToInt(), 1)
      val rect = Rect(left.roundToInt(), top.roundToInt(), left.roundToInt() + width, top.roundToInt() + height)
      placedFlight = rect
      flight.measure(
        MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
      )
      flight.layout(rect.left, rect.top, rect.right, rect.bottom)
      flightRadius = max(mix(current.fromRadius, current.toRadius, clamped), 0f)
      flight.invalidateOutline()
      flight.alpha = mix(current.fromFlightAlpha, current.toFlightAlpha, clamped)
      // The fitted image stays hidden until the flight arrives.
      stage?.alpha = mix(current.fromStage, current.toStage, clamped)
    } else {
      placedFlight = null
      stage?.let {
        it.alpha = mix(current.fromStage, current.toStage, clamped)
        val scale = mix(current.fromScale, current.toScale, progress)
        it.scaleX = scale
        it.scaleY = scale
      }
    }
  }

  private fun arrived() {
    val current = transition ?: return
    if (current.opening) {
      phase = Phase.OPEN
      resetStage()
      val zoom = currentZoom()
      val snapshot = (flight.drawable as? BitmapDrawable)?.bitmap
      if (current.flies && zoom != null && snapshot != null && zoom.bitmap == null && currentImageStatus != "error") {
        // Put the thumbnail in the page itself so the pager and zoom own it during loading.
        if (previewZoom !== zoom) clearPreview()
        zoom.showPreview(snapshot, (scrim.background as? ColorDrawable)?.color ?: Color.TRANSPARENT)
        previewZoom = zoom
      }
      stage?.alpha = 1f
      clearFlight()
      transition = null
      if (current.flies && !reducedMotion && zoom?.displayedBitmap != null) {
        // Insets can settle while the dialog is opening. Present the page at the flight's
        // final position and continue to the laid-out position without a jump.
        val laidOut = rectInFrame(zoom, zoom.displayedRect())
        val offsetX = current.toFrame.centerX() - laidOut.centerX()
        val offsetY = current.toFrame.centerY() - laidOut.centerY()
        if (abs(offsetX) > 1f || abs(offsetY) > 1f) {
          stage?.translationX = offsetX
          stage?.translationY = offsetY
          returnFromDrag()
        }
      }
      restoreSource()
      sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED)
      onPresented?.invoke()
    } else {
      finishClose()
    }
  }

  private fun clearPreview() {
    previewZoom?.showPreview(null)
    previewZoom = null
  }

  fun finishClose() {
    val reopen = reopenAfterClose
    resetPresentation()
    if (reopen) open() else onDismissed?.invoke()
  }

  fun release() {
    resetPresentation()
    source = { null }
    onPresented = null
    onDismissRequest = null
    onDismissed = null
    presentedContent?.let(::removeView)
    presentedContent = null
  }

  private fun resetPresentation() {
    phase = Phase.CLOSED
    closingSource = null
    reopenAfterClose = false
    transition = null
    dragReturn = null
    spring.stop()
    dragging = false
    velocityTracker?.recycle()
    velocityTracker = null
    restoreSource()
    clearFlight()
    clearPreview()
    applyDragPose(DragPose(0f, 0f, 1f, 0f, 0f))
    stage?.alpha = 0f
  }

  private fun clearFlight() {
    placedFlight = null
    flight.visibility = INVISIBLE
    flight.setImageDrawable(null)
    flight.alpha = 1f
  }

  private fun resetStage() {
    stage?.apply {
      translationX = 0f
      translationY = 0f
      scaleX = 1f
      scaleY = 1f
    }
  }

  private fun hide(view: View?) {
    if (view == null || hiddenSource?.first === view) return
    restoreSource()
    hiddenSource = view to view.alpha
    view.alpha = 0f
  }

  private fun restoreSource() {
    hiddenSource?.let { (view, alpha) -> view.alpha = alpha }
    hiddenSource = null
  }

  fun requestDismiss(reason: ViewerDismissReason, velocity: Float = 0f) {
    if (phase != Phase.OPEN && phase != Phase.OPENING && phase != Phase.DRAGGING) return
    close(velocity)
    onDismissRequest?.invoke(reason)
  }

  // Swipe to dismiss

  private fun startsOnStage(x: Float, y: Float): Boolean {
    for (bar in chrome) {
      if (bar.alpha > 0.01f && x >= bar.left && x <= bar.right && y >= bar.top && y <= bar.bottom) return false
    }
    return true
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        velocityTracker?.recycle()
        velocityTracker = if (phase == Phase.OPEN && startsOnStage(event.x, event.y)) VelocityTracker.obtain() else null
        multiTouch = false
      }
      MotionEvent.ACTION_POINTER_DOWN -> multiTouch = true
    }
    velocityTracker?.addMovement(event)
    val handled = super.dispatchTouchEvent(event)
    if (!handled || event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      velocityTracker?.recycle()
      velocityTracker = null
    }
    return handled
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        dragging = false
      }
      MotionEvent.ACTION_MOVE -> {
        if (phase != Phase.OPEN || multiTouch || !startsOnStage(downX, downY) || currentZoom()?.isZoomed == true) return false
        val dx = event.x - downX
        val dy = event.y - downY
        if (dy > touchSlop && dy > abs(dx) * 1.2f) {
          val stage = stage ?: return false
          dragOffsetX = if (dragReturn == null) 0f else stage.translationX - dx * 0.5f
          dragOffsetY = if (dragReturn == null) 0f else stage.translationY - dy
          stopDragReturn()
          stage.alpha = 1f
          clearFlight()
          dragging = true
          phase = Phase.DRAGGING
          parent?.requestDisallowInterceptTouchEvent(true)
          return true
        }
      }
    }
    return false
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!dragging) return super.onTouchEvent(event)
    val dy = event.y - downY
    val height = max(height.toFloat(), 1f)
    when (event.actionMasked) {
      MotionEvent.ACTION_MOVE -> {
        val y = max(dy + dragOffsetY, 0f)
        val x = if (y > 0) (event.x - downX) * 0.5f + dragOffsetX else 0f
        val progress = min(y / (height * 0.45f), 1f)
        applyDragPose(DragPose(
          if (reducedMotion) 0f else x, if (reducedMotion) 0f else y, if (reducedMotion) 1f else 1f - progress * 0.25f,
          1f - progress, max(0f, 1f - progress * 2.5f),
        ))
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> {
        val velocityPixels = velocityTracker?.let {
          it.computeCurrentVelocity(1000)
          it.yVelocity
        } ?: 0f
        val velocity = velocityPixels / resources.displayMetrics.density
        dragging = false
        phase = Phase.OPEN
        if (event.actionMasked == MotionEvent.ACTION_UP && dy > 0 && ((dy > height * 0.12f && velocity >= 0) || velocity > 900)) {
          requestDismiss(ViewerDismissReason.SWIPE, velocityPixels)
        } else {
          returnFromDrag()
        }
      }
    }
    return true
  }

  private fun applyDragPose(pose: DragPose) {
    stage?.apply {
      translationX = pose.x
      translationY = pose.y
      scaleX = pose.scale
      scaleY = pose.scale
    }
    scrim.alpha = pose.scrim
    for (bar in chrome) bar.alpha = pose.chrome
  }

  private fun returnFromDrag() {
    if (reducedMotion) {
      applyDragPose(DragPose(0f, 0f, 1f, 1f, 1f))
      return
    }
    val stage = stage ?: return
    dragReturn = DragPose(stage.translationX, stage.translationY, stage.scaleX, scrim.alpha, chrome.firstOrNull()?.alpha ?: 1f)
    spring.animate(from = 0f, to = 1f, velocity = 0f, duration = min(springDuration * 0.8, 0.3), dampingRatio = 1.0) {
      dragReturn = null
    }
  }

  private fun stopDragReturn() {
    if (dragReturn == null) return
    spring.stop()
    dragReturn = null
  }

}

class HybridNativeMediaViewer private constructor(
  private val anchor: FrameLayout,
  private val content: NitroViewGroup,
  override val nativeState: ViewState,
) : HybridNativeMediaViewerSpec(), NativeView, ViewOperations by nativeState {
  override var sourceView: HybridViewSpec? = null
  override var scrimColor = 0.0
    set(value) { field = value; frame?.scrim?.setBackgroundColor(rgbaToArgb(value)) }
  override var dark = false
  override var reducedMotion = false
    set(value) { field = value; frame?.reducedMotion = value }
  override var springDuration = 0.45
    set(value) { field = value; frame?.springDuration = value }
  override var springDamping = 1.0
    set(value) { field = value; frame?.springDamping = value }
  override var accessibilityText = ""
  override var currentImageStatus = ""
    set(value) { field = value; frame?.currentImageStatus = value }
  override var onDismissRequest: Callback<(reason: ViewerDismissReason) -> Unit>? = null
  override var onPresented: Callback<() -> Unit>? = null
  override var onDismissed: Callback<() -> Unit>? = null

  private var dialog: ViewerDialog? = null
  private var frame: ViewerFrame? = null
  private var wantsPresented = false
  private val showPending = Runnable(::show)

  init {
    nativeState.bind(this)
    anchor.visibility = View.INVISIBLE
    content.tag = nativeState
    anchor.addView(content)
    anchor.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) {
        if (wantsPresented) view.post(showPending)
      }

      override fun onViewDetachedFromWindow(view: View) {
        wantsPresented = false
        teardown()
      }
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
    val previous = content.layoutParams
    if (previous == null || previous.width != width || previous.height != height) {
      content.layoutParams = FrameLayout.LayoutParams(width, height)
    }
    if (wantsPresented && dialog == null) anchor.post(showPending)
  }

  override fun present() {
    wantsPresented = true
    val current = frame
    if (dialog != null && current != null) current.open() else anchor.post(showPending)
  }

  override fun dismiss() {
    wantsPresented = false
    val current = frame
    if (dialog == null || current == null) {
      anchor.post { if (!wantsPresented) runCatching { onDismissed?.callSync() } }
      return
    }
    current.close()
  }

  private fun show() {
    if (!wantsPresented || dialog != null || !anchor.isAttachedToWindow || nativeState.layoutFrame.width <= 0) return
    val activity = AndroidHost.activity
    if (activity.isFinishing || activity.isDestroyed) return
    (content.parent as? ViewGroup)?.removeView(content)
    val root = ViewerFrame(activity, content).apply {
      scrim.setBackgroundColor(rgbaToArgb(scrimColor))
      reducedMotion = this@HybridNativeMediaViewer.reducedMotion
      springDuration = this@HybridNativeMediaViewer.springDuration
      springDamping = this@HybridNativeMediaViewer.springDamping
      currentImageStatus = this@HybridNativeMediaViewer.currentImageStatus
      source = { sourceView?.let { ViewState.of(it).view } }
      contentDescription = accessibilityText
      onDismissRequest = { reason -> runCatching { this@HybridNativeMediaViewer.onDismissRequest?.callSync(reason) } }
      onPresented = { runCatching { this@HybridNativeMediaViewer.onPresented?.callSync() } }
      onDismissed = { closed() }
    }
    val window = ViewerDialog(activity) { root.requestDismiss(ViewerDismissReason.ESCAPE) }
    window.setContentView(root)
    window.setCancelable(false)
    window.window?.apply {
      setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
      setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
      setWindowAnimations(0)
      clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
      addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS)
    }
    dialog = window
    frame = root
    // The settled image and chrome stay hidden until the flight's first frame is ready to draw.
    root.concealSettledContent()
    window.show()
    root.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
      private var tries = 0

      override fun onPreDraw(): Boolean {
        if (root.viewTreeObserver.isAlive) root.viewTreeObserver.removeOnPreDrawListener(this)
        if (frame !== root) return true
        tries += 1
        if ((root.width <= 1 || root.height <= 1) && tries < 4) {
          root.viewTreeObserver.addOnPreDrawListener(this)
          return true
        }
        if (wantsPresented) root.open() else root.finishClose()
        return true
      }
    })
  }

  private fun closed() {
    wantsPresented = false
    teardown()
    runCatching { onDismissed?.callSync() }
  }

  private fun teardown() {
    anchor.removeCallbacks(showPending)
    val window = dialog ?: return
    val root = frame
    dialog = null
    frame = null
    root?.release()
    runCatching { window.dismiss() }
    anchor.addView(content)
    // The anchor is invisible. Restore the tree so the next open does not inherit the hidden close.
    if (content.childCount > 0) content.getChildAt(0).alpha = 1f
    for (index in 1 until content.childCount) content.getChildAt(index).alpha = 1f
  }

  companion object : HybridNativeMediaViewerSpec.Companion {
    override fun constructor(): HybridNativeMediaViewer {
      val anchor = FrameLayout(AndroidHost.context)
      return HybridNativeMediaViewer(anchor, NitroViewGroup(AndroidHost.context), ViewState(anchor))
    }
  }
}
