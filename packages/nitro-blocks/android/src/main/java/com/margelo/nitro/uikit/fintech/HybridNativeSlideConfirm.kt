package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.dynamicanimation.animation.FloatValueHolder
import androidx.dynamicanimation.animation.SpringAnimation
import androidx.dynamicanimation.animation.SpringForce
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

private class SlideConfirmLayout(context: Context) : FrameLayout(context) {
  private val inset = context.fintechDp(4)
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val slop = ViewConfiguration.get(context).scaledTouchSlop
  private val instruction = TextView(context)
  private val thumbShape = fintechShape(radius = 0f)
  private val thumb = FrameLayout(context).apply { background = thumbShape }
  private val glyph = TextView(context)
  private val spinner = ProgressBar(context, null, android.R.attr.progressBarStyleSmall)
  private val current = FloatValueHolder()
  private var spring: SpringAnimation? = null
  private var spec: SlideAppearance? = null
  private var activePointer = MotionEvent.INVALID_POINTER_ID
  private var startX = 0f
  private var startY = 0f
  private var startProgress = 0f
  private var dragging = false
  private var crossed = false
  private var committed = false
  private val rtl get() = layoutDirection == LAYOUT_DIRECTION_RTL
  private val side get() = max(0, height - 2 * inset)
  private val travel get() = max(0, width - side - 2 * inset).toFloat()
  private val showsOutcome get() = spec?.phase == "pending" || spec?.phase == "success"
  private val target get() = if (committed || showsOutcome) 1f else 0f
  var confirm: ((Boolean) -> Boolean)? = null

  init {
    setWillNotDraw(false)
    isFocusable = true
    isClickable = true
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
    descendantFocusability = FOCUS_BLOCK_DESCENDANTS
    minimumHeight = context.fintechDp(60)
    minimumWidth = context.fintechDp(160)
    instruction.gravity = Gravity.CENTER
    instruction.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    instruction.textSize = 15f
    instruction.maxLines = 2
    glyph.gravity = Gravity.CENTER
    glyph.textSize = 23f
    for (view in listOf(instruction, thumb, glyph, spinner)) {
      view.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    addView(instruction)
    addView(thumb)
    thumb.addView(glyph)
    val spinnerSide = context.fintechDp(22)
    thumb.addView(spinner, LayoutParams(spinnerSide, spinnerSide, Gravity.CENTER))
  }

  fun render(next: SlideAppearance?) {
    if (next == null) return
    val previous = spec
    spec = next
    if (previous?.revision != next.revision && (next.phase == "idle" || next.phase == "error")) {
      committed = false
    }
    thumbShape.setColor(selectionColor(next.thumb))
    isEnabled = !next.disabled
    if (next.disabled) finishGesture()
    contentDescription = next.label
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) stateDescription = next.statusLabel.takeIf { it.isNotEmpty() }
    instruction.text = next.statusLabel.ifEmpty { next.label }
    instruction.setTextColor(selectionColor(next.foreground))
    glyph.setTextColor(selectionColor(next.thumbForeground))
    spinner.indeterminateTintList = android.content.res.ColorStateList.valueOf(selectionColor(next.thumbForeground))
    updateGlyph()
    if (previous?.revision != next.revision || (!dragging && previous?.reducedMotion != next.reducedMotion)) {
      moveToTarget()
    }
    requestLayout()
    invalidate()
  }

  private fun updateGlyph() {
    val pending = spec?.phase == "pending"
    val spinning = pending && spec?.reducedMotion == false && isAttachedToWindow
    spinner.visibility = if (spinning) VISIBLE else GONE
    glyph.visibility = if (spinning) INVISIBLE else VISIBLE
    glyph.text = when {
      spec?.phase == "success" -> "✓"
      pending -> "…"
      rtl -> "‹"
      else -> "›"
    }
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    val preferred = max(minimumHeight, instruction.lineHeight * 2 + 3 * inset)
    setMeasuredDimension(
      resolveSize(max(minimumWidth, suggestedMinimumWidth), widthMeasureSpec),
      resolveSize(preferred, heightMeasureSpec),
    )
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val labelWidth = max(0, width - side - 4 * inset)
    val labelLeft = if (rtl == !showsOutcome) 2 * inset else side + 2 * inset
    instruction.measure(MeasureSpec.makeMeasureSpec(labelWidth, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    instruction.layout(labelLeft, 0, labelLeft + labelWidth, height)
    val size = MeasureSpec.makeMeasureSpec(side, MeasureSpec.EXACTLY)
    thumb.measure(size, size)
    val thumbLeft = if (rtl) width - inset - side else inset
    thumb.layout(thumbLeft, inset, thumbLeft + side, inset + side)
    if (thumbShape.cornerRadius != side / 2f) thumbShape.cornerRadius = side / 2f
    position(current.value)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val style = spec ?: return
    val radius = height / 2f
    paint.color = selectionColor(style.track)
    canvas.drawRoundRect(0f, 0f, width.toFloat(), height.toFloat(), radius, radius, paint)
    val fill = min(width.toFloat(), current.value * travel + side + 2 * inset)
    paint.color = selectionColor(style.fill)
    canvas.drawRoundRect(if (rtl) width - fill else 0f, 0f, if (rtl) width.toFloat() else fill, height.toFloat(), radius, radius, paint)
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (!isEnabled || committed || travel <= 0f) return false
    val index = event.findPointerIndex(activePointer)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        if (event.x < thumb.x - slop || event.x > thumb.x + thumb.width + slop) return false
        glyph.alpha = spec?.pressedOpacity?.toFloat() ?: 1f
        activePointer = event.getPointerId(0)
        startX = event.x
        startY = event.y
        startProgress = current.value
        spring?.cancel()
        crossed = current.value >= (spec?.threshold ?: 0.85)
        return true
      }
      MotionEvent.ACTION_MOVE -> if (index >= 0) {
        val x = event.getX(index) - startX
        val y = event.getY(index) - startY
        if (!dragging && abs(y) > slop && abs(y) > abs(x)) {
          finishGesture()
          moveToTarget()
          return false
        }
        if (!dragging && abs(x) > slop) {
          dragging = true
          parent?.requestDisallowInterceptTouchEvent(true)
        }
        if (dragging) track(x)
      }
      MotionEvent.ACTION_UP -> {
        if (dragging && index >= 0) track(event.getX(index) - startX)
        val accepted = dragging && crossed
        finishGesture()
        if (!accepted || !commit(touch = true)) moveToTarget()
      }
      MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL -> { finishGesture(); moveToTarget() }
    }
    return true
  }

  private fun track(delta: Float) {
    current.value = (startProgress + (if (rtl) -delta else delta) / travel).coerceIn(0f, 1f)
    position(current.value)
    val reached = current.value >= (spec?.threshold ?: 0.85)
    if (reached && !crossed) performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
    crossed = reached
  }

  private fun position(value: Float) {
    thumb.translationX = (if (rtl) -1 else 1) * travel * value
    instruction.alpha = if (showsOutcome) 1f else 1f - min(1f, value * 1.65f)
    invalidate()
  }

  private fun finishGesture() {
    if (activePointer != MotionEvent.INVALID_POINTER_ID) parent?.requestDisallowInterceptTouchEvent(false)
    activePointer = MotionEvent.INVALID_POINTER_ID
    glyph.alpha = 1f
    dragging = false
    crossed = false
  }

  private fun moveToTarget() {
    val style = spec ?: return
    if (style.reducedMotion || !isAttachedToWindow) {
      spring?.cancel()
      current.value = target
      position(target)
      return
    }
    val animation = spring ?: SpringAnimation(current).apply {
      setMinimumVisibleChange(0.002f)
      setMinValue(0f)
      setMaxValue(1f)
      addUpdateListener { _, value, _ -> position(value) }
      spring = SpringForce().apply { stiffness = SpringForce.STIFFNESS_MEDIUM }
    }.also { spring = it }
    animation.spring.dampingRatio = style.damping.toFloat().coerceIn(0.65f, 1f)
    animation.animateToFinalPosition(target)
  }

  override fun performClick(): Boolean {
    if (!commit(touch = false)) return false
    super.performClick()
    return true
  }

  private fun commit(touch: Boolean): Boolean {
    if (!isEnabled || committed) return false
    val confirm = confirm ?: return false
    committed = true
    val accepted = confirm(touch)
    if (!accepted) committed = false
    moveToTarget()
    return accepted
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.className = "android.widget.Button"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && isEnabled) info.hintText = spec?.hint
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R && !spec?.statusLabel.isNullOrEmpty()) {
      info.contentDescription = "${spec?.label}, ${spec?.statusLabel}"
    }
  }

  override fun onRtlPropertiesChanged(layoutDirection: Int) {
    super.onRtlPropertiesChanged(layoutDirection)
    updateGlyph()
    requestLayout()
  }

  override fun onAttachedToWindow() { super.onAttachedToWindow(); updateGlyph() }

  override fun onDetachedFromWindow() {
    finishGesture()
    spring?.cancel()
    spring = null
    spinner.visibility = GONE
    super.onDetachedFromWindow()
  }
}

class HybridNativeSlideConfirm private constructor(
  private val slide: SlideConfirmLayout,
  override val nativeState: ViewState,
) : HybridNativeSlideConfirmSpec(), NativeView, ViewOperations by nativeState {
  override var appearance: SlideAppearance? = null
    set(value) {
      if (field == value) return
      field = value
      slide.render(value)
    }
  override var onConfirm: Callback<(Boolean) -> Boolean>? = null

  init {
    nativeState.bind(this)
    slide.confirm = { touch -> runCatching { onConfirm?.callSync(touch) }.getOrNull() == true }
  }

  companion object : HybridNativeSlideConfirmSpec.Companion {
    override fun constructor(): HybridNativeSlideConfirm {
      val slide = SlideConfirmLayout(selectionContext())
      return HybridNativeSlideConfirm(slide, ViewState(slide, selectionMeasure(slide)))
    }
  }
}
