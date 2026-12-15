package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.os.Bundle
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.OverScroller
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridImageSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * One zoomable image with its own physics: pinch around the fingers with rubber band past the
 * limits, double tap to a point and back, pan inside the image's bounds with rubber band at the
 * edges, and fling. Zoomed in it keeps the drag until the image reaches an edge, then lets the
 * pager around it take over; at the fitted scale it never holds a drag.
 */
internal class ZoomImageView(context: Context) : View(context) {
  var bitmap: Bitmap? = null
    set(value) {
      if (field === value) return
      val previousPreview = preview
      field = value
      preview = null
      background = null
      if (previousPreview != null && value != null && fitted(previousPreview) == fitted(value)) {
        invalidate()
      } else {
        reset()
      }
    }
  private var preview: Bitmap? = null
  val displayedBitmap: Bitmap? get() = bitmap ?: preview

  fun showPreview(image: Bitmap?, backgroundColor: Int = 0) {
    if (bitmap != null || preview === image) return
    preview = image
    if (image == null) background = null else setBackgroundColor(backgroundColor)
    reset()
  }

  var maxZoom = 4f
  var doubleTapZoom = 2.5f
  var reducedMotion = false
  var springDuration = 0.3
  var springDamping = 0.86
  var alt = ""
    set(value) { field = value; contentDescription = value.ifEmpty { null } }
  var zoomInLabel = ""
  var zoomOutLabel = ""
  var onZoomChange: ((Float) -> Unit)? = null
  var onSingleTap: (() -> Unit)? = null

  /** Zoom relative to the fitted image, and the image center's offset from the view center. */
  var scale = 1f
    private set
  private var offsetX = 0f
  private var offsetY = 0f
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
  private val drawMatrix = Matrix()
  private val scroller = OverScroller(context)
  private var animationFrom = floatArrayOf(1f, 0f, 0f)
  private var animationTo = floatArrayOf(1f, 0f, 0f)
  private val animation = MediaSpring { progress ->
    scale = animationFrom[0] + (animationTo[0] - animationFrom[0]) * progress
    offsetX = animationFrom[1] + (animationTo[1] - animationFrom[1]) * progress
    offsetY = animationFrom[2] + (animationTo[2] - animationFrom[2]) * progress
    invalidate()
  }
  private var scaling = false
  private val zoomInAction = View.generateViewId()
  private val zoomOutAction = View.generateViewId()

  val isZoomed get() = scale > 1.01f

  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
  }

  private val scaleDetector = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
    override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
      if (displayedBitmap == null) return false
      animation.stop()
      scroller.forceFinished(true)
      scaling = true
      parent?.requestDisallowInterceptTouchEvent(true)
      return true
    }

    override fun onScale(detector: ScaleGestureDetector): Boolean {
      var factor = detector.scaleFactor
      val next = scale * factor
      // Past the limits the pinch meets growing resistance.
      if (next > maxZoom || next < 1f) factor = factor.toDouble().pow(0.35).toFloat()
      zoomAround(scale * factor, detector.focusX, detector.focusY)
      return true
    }

    override fun onScaleEnd(detector: ScaleGestureDetector) {
      scaling = false
      settle(report = true)
    }
  })

  private val gestureDetector = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
    override fun onDown(e: MotionEvent): Boolean {
      scroller.forceFinished(true)
      if (isZoomed) parent?.requestDisallowInterceptTouchEvent(true)
      return true
    }

    override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
      onSingleTap?.invoke()
      return true
    }

    override fun onDoubleTap(e: MotionEvent): Boolean {
      if (displayedBitmap == null) return false
      if (isZoomed) animateTo(1f, 0f, 0f) else zoomTo(min(doubleTapZoom, maxZoom), e.x, e.y)
      return true
    }

    override fun onScroll(e1: MotionEvent?, e2: MotionEvent, distanceX: Float, distanceY: Float): Boolean {
      if (!isZoomed || scaling) return false
      val (limitX, limitY) = limits(scale)
      // At an edge in the direction of the drag, the pager takes the gesture.
      val atEdge = (distanceX > 0 && offsetX <= -limitX + 0.5f) || (distanceX < 0 && offsetX >= limitX - 0.5f)
      if (atEdge && abs(distanceX) > abs(distanceY)) {
        parent?.requestDisallowInterceptTouchEvent(false)
        return false
      }
      offsetX = rubberBand(offsetX - distanceX, limitX)
      offsetY = rubberBand(offsetY - distanceY, limitY)
      invalidate()
      return true
    }

    override fun onFling(e1: MotionEvent?, e2: MotionEvent, velocityX: Float, velocityY: Float): Boolean {
      if (!isZoomed) return false
      val (limitX, limitY) = limits(scale)
      if (abs(offsetX) > limitX || abs(offsetY) > limitY) return false
      scroller.fling(
        offsetX.toInt(), offsetY.toInt(), velocityX.toInt(), velocityY.toInt(),
        -limitX.toInt(), limitX.toInt(), -limitY.toInt(), limitY.toInt(),
      )
      postOnAnimation(::stepFling)
      return true
    }
  })

  private fun stepFling() {
    if (!scroller.computeScrollOffset()) return
    offsetX = scroller.currX.toFloat()
    offsetY = scroller.currY.toFloat()
    invalidate()
    postOnAnimation(::stepFling)
  }

  /** The fitted image size in pixels at scale 1. */
  private fun fitted(image: Bitmap? = displayedBitmap): Pair<Float, Float> {
    if (image == null || image.width <= 0 || image.height <= 0 || width <= 0 || height <= 0) return width.toFloat() to height.toFloat()
    val fit = min(width.toFloat() / image.width, height.toFloat() / image.height)
    return image.width * fit to image.height * fit
  }

  /** How far the image center may move from the view center at `zoom`. */
  private fun limits(zoom: Float): Pair<Float, Float> {
    val (fittedWidth, fittedHeight) = fitted()
    return max((fittedWidth * zoom - width) / 2f, 0f) to max((fittedHeight * zoom - height) / 2f, 0f)
  }

  private fun rubberBand(value: Float, limit: Float): Float {
    if (abs(value) <= limit) return value
    val over = abs(value) - limit
    val damped = (1f - 1f / (over * 0.55f / max(width, 1) + 1f)) * width
    return (limit + damped) * if (value < 0) -1 else 1
  }

  private fun zoomAround(next: Float, focusX: Float, focusY: Float) {
    val centerX = width / 2f + offsetX
    val centerY = height / 2f + offsetY
    val ratio = next / scale
    offsetX = focusX - (focusX - centerX) * ratio - width / 2f
    offsetY = focusY - (focusY - centerY) * ratio - height / 2f
    scale = next
    invalidate()
  }

  private fun zoomTo(target: Float, focusX: Float, focusY: Float) {
    val centerX = width / 2f + offsetX
    val centerY = height / 2f + offsetY
    val ratio = target / scale
    var x = focusX - (focusX - centerX) * ratio - width / 2f
    var y = focusY - (focusY - centerY) * ratio - height / 2f
    val (limitX, limitY) = limits(target)
    x = x.coerceIn(-limitX, limitX)
    y = y.coerceIn(-limitY, limitY)
    animateTo(target, x, y)
  }

  /** Bring the zoom and offset back inside their limits after a gesture. */
  private fun settle(report: Boolean) {
    val target = scale.coerceIn(1f, maxZoom)
    val (limitX, limitY) = limits(target)
    val x = if (target <= 1f) 0f else offsetX.coerceIn(-limitX, limitX)
    val y = if (target <= 1f) 0f else offsetY.coerceIn(-limitY, limitY)
    if (target != scale || x != offsetX || y != offsetY) animateTo(target, x, y, report) else if (report) onZoomChange?.invoke(scale)
  }

  private fun animateTo(targetScale: Float, x: Float, y: Float, report: Boolean = true) {
    animationFrom = floatArrayOf(scale, offsetX, offsetY)
    animationTo = floatArrayOf(targetScale, x, y)
    if (report) onZoomChange?.invoke(targetScale)
    if (reducedMotion || !isAttachedToWindow) {
      animation.set(1f)
      return
    }
    animation.animate(from = 0f, to = 1f, velocity = 0f, duration = springDuration, dampingRatio = springDamping)
  }

  fun reset(animated: Boolean = false) {
    scroller.forceFinished(true)
    if (animated && isZoomed) {
      animateTo(1f, 0f, 0f)
      return
    }
    animation.stop()
    scale = 1f
    offsetX = 0f
    offsetY = 0f
    invalidate()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    reset()
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    animation.stop()
    scroller.forceFinished(true)
  }

  /** The image as drawn now, in this view's coordinates. */
  fun displayedRect(): RectF {
    val (fittedWidth, fittedHeight) = fitted()
    val drawnWidth = fittedWidth * scale
    val drawnHeight = fittedHeight * scale
    val left = (width - drawnWidth) / 2f + offsetX
    val top = (height - drawnHeight) / 2f + offsetY
    return RectF(left, top, left + drawnWidth, top + drawnHeight)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val image = displayedBitmap ?: return
    val rect = displayedRect()
    drawMatrix.reset()
    drawMatrix.setScale(rect.width() / image.width, rect.height() / image.height)
    drawMatrix.postTranslate(rect.left, rect.top)
    canvas.drawBitmap(image, drawMatrix, paint)
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) animation.stop()
    scaleDetector.onTouchEvent(event)
    gestureDetector.onTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
      if (!scaling && scroller.isFinished) settle(report = false)
    }
    return true
  }

  // Accessibility: an image with zoom actions.

  override fun getAccessibilityClassName(): CharSequence = "android.widget.ImageView"

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    if (displayedBitmap != null && zoomInLabel.isNotEmpty() && scale < maxZoom - 0.01f) {
      info.addAction(AccessibilityNodeInfo.AccessibilityAction(zoomInAction, zoomInLabel))
    }
    if (zoomOutLabel.isNotEmpty() && isZoomed) {
      info.addAction(AccessibilityNodeInfo.AccessibilityAction(zoomOutAction, zoomOutLabel))
    }
  }

  override fun performAccessibilityAction(action: Int, arguments: Bundle?): Boolean = when (action) {
    zoomInAction -> {
      zoomTo(min(scale * 1.5f, maxZoom), width / 2f, height / 2f)
      true
    }
    zoomOutAction -> {
      val target = max(scale / 1.5f, 1f)
      if (target <= 1.01f) animateTo(1f, 0f, 0f) else zoomTo(target, width / 2f, height / 2f)
      true
    }
    else -> super.performAccessibilityAction(action, arguments)
  }
}

class HybridNativeZoomView private constructor(
  private val zoom: ZoomImageView,
  override val nativeState: ViewState,
) : HybridNativeZoomViewSpec(), NativeView, ViewOperations by nativeState {
  override var image: HybridImageSpec? = null
    set(value) { field = value; zoom.bitmap = value?.bitmap }
  override var maxZoom = 4.0
    set(value) { field = value; zoom.maxZoom = max(value.toFloat(), 1f) }
  override var doubleTapZoom = 2.5
    set(value) { field = value; zoom.doubleTapZoom = max(value.toFloat(), 1f) }
  override var reducedMotion = false
    set(value) { field = value; zoom.reducedMotion = value }
  override var springDuration = 0.3
    set(value) { field = value; zoom.springDuration = value }
  override var springDamping = 0.86
    set(value) { field = value; zoom.springDamping = value }
  override var accessibilityText = ""
    set(value) { field = value; zoom.alt = value }
  override var zoomInLabel = ""
    set(value) { field = value; zoom.zoomInLabel = value }
  override var zoomOutLabel = ""
    set(value) { field = value; zoom.zoomOutLabel = value }
  override var onZoomChange: Callback<(scale: Double) -> Unit>? = null
    set(value) {
      field = value
      zoom.onZoomChange = value?.let { callback -> { scale -> zoom.post { runCatching { callback.callSync(scale.toDouble()) } } } }
    }
  override var onSingleTap: Callback<() -> Unit>? = null
    set(value) {
      field = value
      zoom.onSingleTap = value?.let { callback -> { runCatching { callback.callSync() } } }
    }

  init {
    nativeState.bind(this)
  }

  override fun resetZoom(animated: Boolean) {
    zoom.reset(animated)
  }

  companion object : HybridNativeZoomViewSpec.Companion {
    override fun constructor(): HybridNativeZoomView {
      val zoom = ZoomImageView(AndroidHost.context)
      return HybridNativeZoomView(zoom, ViewState(zoom))
    }
  }
}
