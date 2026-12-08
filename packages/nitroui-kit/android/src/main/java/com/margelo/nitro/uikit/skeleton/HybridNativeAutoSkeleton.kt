package com.margelo.nitro.uikit

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.GradientDrawable
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.ImageView
import android.widget.TextView
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Bone geometry. The numbers match `bones.ts`: one pill per text line, an image's frame, and one
 * block for a short button. Layout containers contribute nothing. Lengths below are in pixels.
 */
private data class SkeletonBone(val rect: RectF, val radius: Float, val clips: List<SkeletonClip>)

/** A clipping ancestor plus its corner radius in wrapper coordinates. */
private data class SkeletonClip(val rect: RectF, val radius: Float)

private class AutoSkeletonGroup(context: Context) : NitroViewGroup(context) {
  private val bonePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
  private val shimmerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_ATOP)
  }
  private val shift = Matrix()
  private var gradient: LinearGradient? = null
  private var band = 0f
  private var phase = 0f
  private var boneAlpha = 1f
  private val clipPath = Path()
  private var bones: List<SkeletonBone> = emptyList()

  var loading = false
  var animating = false
  var shimmer = false
  var boneColor = Color.rgb(210, 210, 210)
  var highlight = Color.argb(140, 255, 255, 255)
    set(value) {
      if (field == value) return
      field = value
      gradient = null
    }
  var cycleMillis: Long = 1150
    set(value) {
      field = value
      pulse.duration = (value / 2).coerceAtLeast(1)
      sweepAnim.duration = value.coerceAtLeast(1)
    }

  private val pulse = ValueAnimator.ofFloat(1f, 0.55f).apply {
    duration = 575
    repeatCount = ValueAnimator.INFINITE
    repeatMode = ValueAnimator.REVERSE
    interpolator = AccelerateDecelerateInterpolator()
    addUpdateListener {
      boneAlpha = it.animatedValue as Float
      invalidate()
    }
  }
  private val sweepAnim = ValueAnimator.ofFloat(0f, 1f).apply {
    duration = 1150
    repeatCount = ValueAnimator.INFINITE
    interpolator = LinearInterpolator()
    addUpdateListener {
      phase = it.animatedValue as Float
      invalidate()
    }
  }

  init {
    setWillNotDraw(false)
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (loading) return true
    return super.onInterceptTouchEvent(event)
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (loading) return true
    return super.onTouchEvent(event)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    for (index in 0 until childCount) {
      getChildAt(index).alpha = if (loading) 0f else 1f
    }
    importantForAccessibility = if (loading) {
      IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    } else {
      IMPORTANT_FOR_ACCESSIBILITY_AUTO
    }
    // The bones must stay inside the wrapper even if a descendant lays out past it.
    clipChildren = true
    clipToPadding = true
    if (loading) rebuild() else clearBones()
    syncMotion()
  }

  override fun onSizeChanged(width: Int, height: Int, oldWidth: Int, oldHeight: Int) {
    super.onSizeChanged(width, height, oldWidth, oldHeight)
    if (width != oldWidth) gradient = null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    syncMotion()
  }

  override fun onDetachedFromWindow() {
    pulse.cancel()
    sweepAnim.cancel()
    boneAlpha = 1f
    super.onDetachedFromWindow()
  }

  override fun dispatchDraw(canvas: Canvas) {
    super.dispatchDraw(canvas)
    // A descendant changing its text or layout invalidates up to us without triggering
    // our own onLayout. Keep the existing drawing when the geometry is unchanged.
    if (loading) rebuild()
    if (!loading || bones.isEmpty()) return
    bonePaint.color = boneColor
    if (shimmer && animating) {
      val checkpoint = canvas.saveLayer(0f, 0f, width.toFloat(), height.toFloat(), null)
      bonePaint.alpha = 255
      drawBones(canvas)
      drawSweep(canvas)
      canvas.restoreToCount(checkpoint)
    } else {
      bonePaint.alpha = (boneAlpha * 255f).roundToInt().coerceIn(0, 255)
      drawBones(canvas)
    }
  }

  fun syncMotion() {
    val pulseOn = loading && animating && !shimmer && isAttachedToWindow
    val sweepOn = loading && animating && shimmer && isAttachedToWindow
    if (pulseOn) {
      if (!pulse.isStarted) pulse.start()
    } else if (pulse.isStarted) {
      pulse.cancel()
      boneAlpha = 1f
    }
    if (sweepOn) {
      if (!sweepAnim.isStarted) sweepAnim.start()
    } else if (sweepAnim.isStarted) {
      sweepAnim.cancel()
    }
    if (!pulseOn) boneAlpha = 1f
    invalidate()
  }

  private fun clearBones() {
    bones = emptyList()
    gradient = null
  }

  private fun rebuild() {
    val next = ArrayList<SkeletonBone>()
    val hostClip = SkeletonClip(RectF(0f, 0f, width.toFloat(), height.toFloat()), 0f)
    val stack = ArrayList<SkeletonClip>(4)
    stack.add(hostClip)
    for (index in 0 until childCount) collect(getChildAt(index), stack, next)
    if (next == bones) return
    bones = next
    invalidate()
  }

  private fun drawBones(canvas: Canvas) {
    for (bone in bones) {
      val saved = canvas.save()
      for (clip in bone.clips) {
        if (clip.radius > 0) {
          clipPath.rewind()
          clipPath.addRoundRect(clip.rect, clip.radius, clip.radius, Path.Direction.CW)
          canvas.clipPath(clipPath)
        } else {
          canvas.clipRect(clip.rect)
        }
      }
      canvas.drawRoundRect(bone.rect, bone.radius, bone.radius, bonePaint)
      canvas.restoreToCount(saved)
    }
  }

  private fun drawSweep(canvas: Canvas) {
    if (width <= 0) return
    val shader = gradient ?: LinearGradient(
      0f, 0f, width * 0.45f, 0f,
      intArrayOf(Color.TRANSPARENT, highlight, Color.TRANSPARENT),
      floatArrayOf(0f, 0.5f, 1f),
      Shader.TileMode.CLAMP,
    ).also {
      band = width * 0.45f
      gradient = it
    }
    shift.setTranslate(-band + (width + band) * phase, 0f)
    shader.setLocalMatrix(shift)
    shimmerPaint.shader = shader
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), shimmerPaint)
  }

  private fun fits(rect: RectF, clips: List<SkeletonClip>, radius: Float): SkeletonBone? {
    val visible = RectF(rect)
    for (clip in clips) {
      if (!visible.intersect(clip.rect)) return null
    }
    return SkeletonBone(rect, radius, clips.toList())
  }

  private fun collect(view: View, clips: MutableList<SkeletonClip>, out: MutableList<SkeletonBone>) {
    if (view is SkeletonIgnoreGroup || view.visibility != View.VISIBLE) return
    val raw = Rect(0, 0, view.width, view.height)
    offsetDescendantRectToMyCoords(view, raw)
    val frame = RectF(raw)
    val density = resources.displayMetrics.density
    val minSide = 2f * density
    if (frame.width() < minSide || frame.height() < minSide) return
    val pushed = clips(view)
    if (pushed) {
      val rounded = view.clipToOutline || (view.tag as? ViewState)?.clipsToBounds == true
      clips.add(SkeletonClip(frame, if (rounded) cornerRadius(view) else 0f))
    }
    when (view) {
      is TextView -> textBones(view, clips, out, density)
      is ImageView -> fits(frame, clips, imageRadius(view, frame))?.let { out.add(it) }
      else -> {
        val short = frame.height() <= 56f * density
        val button = view.isClickable && short
        val filled = filled(view)
        val filledControl = filled && short && contains(view) { it is TextView } && !contains(view) { it is ImageView }
        if (button || filledControl) {
          fits(frame, clips, controlRadius(view, frame, density))?.let { out.add(it) }
        } else if (view is ViewGroup && view.childCount > 0) {
          for (index in 0 until view.childCount) collect(view.getChildAt(index), clips, out)
        } else if (filled) {
          fits(frame, clips, imageRadius(view, frame))?.let { out.add(it) }
        }
      }
    }
    if (pushed) clips.removeAt(clips.lastIndex)
  }

  private fun cornerRadius(view: View): Float {
    val state = view.tag as? ViewState
    if (state != null && state.cornerRadius > 0.0) return (state.cornerRadius * state.density).toFloat()
    val bg = view.background
    if (bg is GradientDrawable) {
      val radius = bg.cornerRadius
      if (radius > 0f) return radius
    }
    return 0f
  }

  private fun clips(view: View): Boolean {
    val state = view.tag as? ViewState
    return view.clipToOutline || state?.clipsToBounds == true || (view is ViewGroup && view.clipChildren)
  }

  private fun textBones(text: TextView, clips: List<SkeletonClip>, out: MutableList<SkeletonBone>, density: Float) {
    val layout = text.layout ?: return
    val content = text.text?.toString() ?: return
    if (content.isBlank()) return
    val minSide = 2f * density
    val minBar = 4f * density
    val leftPad = text.compoundPaddingLeft.toFloat()
    val topPad = text.extendedPaddingTop.toFloat()
    for (line in 0 until layout.lineCount) {
      val start = layout.getLineStart(line)
      val end = layout.getLineEnd(line)
      if (start >= end || content.substring(start, end).isBlank()) continue
      val width = layout.getLineWidth(line)
      val height = (layout.getLineBottom(line) - layout.getLineTop(line)).toFloat()
      if (width < minSide || height < minSide) continue
      val barHeight = min(height, max(minBar, height * 0.62f))
      val left = leftPad + layout.getLineLeft(line)
      val top = topPad + layout.getLineTop(line) + (height - barHeight) / 2f
      val lineRect = Rect(
        left.roundToInt(),
        top.roundToInt(),
        (left + width).roundToInt(),
        (top + barHeight).roundToInt(),
      )
      offsetDescendantRectToMyCoords(text, lineRect)
      if (lineRect.width() < minSide || lineRect.height() < minSide) continue
      fits(RectF(lineRect), clips, barHeight / 2f)?.let { out.add(it) }
    }
  }

  private fun contains(view: View, match: (View) -> Boolean): Boolean {
    if (view !is ViewGroup) return false
    for (index in 0 until view.childCount) {
      val child = view.getChildAt(index)
      if (child is SkeletonIgnoreGroup) continue
      if (match(child) || contains(child, match)) return true
    }
    return false
  }

  private fun filled(view: View): Boolean {
    val drawable = view.background as? GradientDrawable ?: return false
    val color = drawable.color ?: return false
    return Color.alpha(color.defaultColor) > 2
  }

  private fun imageRadius(view: View, frame: RectF): Float {
    val cap = min(frame.width(), frame.height()) / 2f
    val radius = cornerRadius(view)
    if (radius <= 0f) return 0f
    return min(radius, cap)
  }

  private fun controlRadius(view: View, frame: RectF, density: Float): Float {
    val cap = min(frame.width(), frame.height()) / 2f
    val existing = cornerRadius(view)
    val chosen = if (existing > 0f) existing else min(8f * density, cap)
    return min(chosen, cap)
  }
}

class HybridNativeAutoSkeleton private constructor(
  private val group: AutoSkeletonGroup,
  override val nativeState: ViewState,
) : HybridNativeAutoSkeletonSpec(), NativeView, ViewOperations by nativeState {
  override var loading: Boolean = false
    set(value) {
      field = value
      group.loading = value
      group.requestLayout()
    }
  override var animating: Boolean = false
    set(value) {
      field = value
      group.animating = value
      group.syncMotion()
    }
  override var shimmer: Boolean = false
    set(value) {
      field = value
      group.shimmer = value
      group.syncMotion()
    }
  override var cycleDuration: Double = 1.15
    set(value) {
      field = value
      group.cycleMillis = (value * 1000).toLong().coerceAtLeast(1)
    }
  override var boneColor: Double = 0.0
    set(value) {
      field = value
      group.boneColor = rgbaToArgb(value)
      group.invalidate()
    }
  override var highlightColor: Double? = null
    set(value) {
      field = value
      group.highlight = value?.let(::rgbaToArgb) ?: Color.argb(140, 255, 255, 255)
      group.invalidate()
    }

  init {
    nativeState.bind(this)
  }

  companion object : HybridNativeAutoSkeletonSpec.Companion {
    override fun constructor(): HybridNativeAutoSkeleton {
      val group = AutoSkeletonGroup(AndroidHost.context)
      return HybridNativeAutoSkeleton(group, ViewState(group))
    }
  }
}
