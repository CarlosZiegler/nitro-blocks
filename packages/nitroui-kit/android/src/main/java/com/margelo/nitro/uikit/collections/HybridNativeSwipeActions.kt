package com.margelo.nitro.uikit

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Build
import android.os.Bundle
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.accessibility.AccessibilityNodeInfo
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.TextView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.HybridViewSpec
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.NitroViewGroup
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.lang.ref.WeakReference
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Coordinates open swipe rows per group on the UI thread so at most one row stays open at a time. */
private object SwipeActionsCoordinator {
  private val openByGroup = mutableMapOf<String, WeakReference<SwipeActionsGroup>>()

  fun willOpen(row: SwipeActionsGroup, groupId: String) {
    val key = groupId.ifEmpty { "default" }
    val existing = openByGroup[key]?.get()
    if (existing != null && existing !== row) {
      existing.closeFromCoordinator()
    }
    openByGroup[key] = WeakReference(row)
  }

  fun didClose(row: SwipeActionsGroup, groupId: String) {
    val key = groupId.ifEmpty { "default" }
    if (openByGroup[key]?.get() === row) {
      openByGroup.remove(key)
    }
  }
}

/** Draws crisp stroke glyphs for common swipe action icons on Android without requiring external fonts. */
private class SwipeGlyphView(context: Context, private val icon: String, color: Int) : View(context) {
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    this.color = color
    style = Paint.Style.STROKE
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
  }
  private val path = Path()

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val w = width.toFloat()
    val h = height.toFloat()
    val s = min(w, h)
    if (s <= 0f) return
    val ox = (w - s) * 0.5f
    val oy = (h - s) * 0.5f
    paint.strokeWidth = max(1.5f, s * 0.095f)
    path.reset()

    when {
      icon.contains("trash") -> {
        path.moveTo(ox + s * 0.20f, oy + s * 0.28f)
        path.lineTo(ox + s * 0.80f, oy + s * 0.28f)
        path.moveTo(ox + s * 0.36f, oy + s * 0.28f)
        path.lineTo(ox + s * 0.36f, oy + s * 0.16f)
        path.lineTo(ox + s * 0.64f, oy + s * 0.16f)
        path.lineTo(ox + s * 0.64f, oy + s * 0.28f)
        path.moveTo(ox + s * 0.28f, oy + s * 0.28f)
        path.lineTo(ox + s * 0.32f, oy + s * 0.84f)
        path.lineTo(ox + s * 0.68f, oy + s * 0.84f)
        path.lineTo(ox + s * 0.72f, oy + s * 0.28f)
        path.moveTo(ox + s * 0.44f, oy + s * 0.42f)
        path.lineTo(ox + s * 0.44f, oy + s * 0.70f)
        path.moveTo(ox + s * 0.56f, oy + s * 0.42f)
        path.lineTo(ox + s * 0.56f, oy + s * 0.70f)
      }
      icon.contains("archive") -> {
        path.addRect(ox + s * 0.16f, oy + s * 0.20f, ox + s * 0.84f, oy + s * 0.38f, Path.Direction.CW)
        path.addRect(ox + s * 0.22f, oy + s * 0.38f, ox + s * 0.78f, oy + s * 0.82f, Path.Direction.CW)
        path.moveTo(ox + s * 0.40f, oy + s * 0.55f)
        path.lineTo(ox + s * 0.60f, oy + s * 0.55f)
      }
      icon.contains("envelope") -> {
        path.addRect(ox + s * 0.14f, oy + s * 0.26f, ox + s * 0.86f, oy + s * 0.76f, Path.Direction.CW)
        path.moveTo(ox + s * 0.14f, oy + s * 0.28f)
        path.lineTo(ox + s * 0.50f, oy + s * 0.56f)
        path.lineTo(ox + s * 0.86f, oy + s * 0.28f)
      }
      icon.contains("pin") -> {
        path.moveTo(ox + s * 0.34f, oy + s * 0.22f)
        path.lineTo(ox + s * 0.66f, oy + s * 0.22f)
        path.lineTo(ox + s * 0.60f, oy + s * 0.52f)
        path.lineTo(ox + s * 0.72f, oy + s * 0.60f)
        path.lineTo(ox + s * 0.28f, oy + s * 0.60f)
        path.lineTo(ox + s * 0.40f, oy + s * 0.52f)
        path.close()
        path.moveTo(ox + s * 0.50f, oy + s * 0.60f)
        path.lineTo(ox + s * 0.50f, oy + s * 0.86f)
      }
      icon.contains("flag") -> {
        path.moveTo(ox + s * 0.26f, oy + s * 0.86f)
        path.lineTo(ox + s * 0.26f, oy + s * 0.18f)
        path.lineTo(ox + s * 0.76f, oy + s * 0.32f)
        path.lineTo(ox + s * 0.26f, oy + s * 0.50f)
      }
      icon.contains("bell") -> {
        path.moveTo(ox + s * 0.24f, oy + s * 0.70f)
        path.lineTo(ox + s * 0.76f, oy + s * 0.70f)
        path.moveTo(ox + s * 0.30f, oy + s * 0.70f)
        path.lineTo(ox + s * 0.30f, oy + s * 0.44f)
        path.quadTo(ox + s * 0.50f, oy + s * 0.16f, ox + s * 0.70f, oy + s * 0.44f)
        path.lineTo(ox + s * 0.70f, oy + s * 0.70f)
        if (icon.contains("slash")) {
          path.moveTo(ox + s * 0.18f, oy + s * 0.20f)
          path.lineTo(ox + s * 0.82f, oy + s * 0.84f)
        }
      }
      else -> {
        path.moveTo(ox + s * 0.22f, oy + s * 0.52f)
        path.lineTo(ox + s * 0.42f, oy + s * 0.72f)
        path.lineTo(ox + s * 0.78f, oy + s * 0.30f)
      }
    }
    canvas.drawPath(path, paint)
  }
}

private class SwipeActionsGroup(context: Context) : NitroViewGroup(context) {
  val contentContainer = NitroViewGroup(context)
  private val leadingTray = FrameLayout(context)
  private val trailingTray = FrameLayout(context)

  private var leadingButtons = emptyList<View>()
  private var trailingButtons = emptyList<View>()
  private var leadingOverflow: View? = null
  private var trailingOverflow: View? = null
  private var overflowMenu: PopupMenu? = null

  var overflowLabel = "More actions"
    set(value) {
      field = value
      leadingOverflow?.contentDescription = value
      trailingOverflow?.contentDescription = value
    }

  var groupId = "default"
  var leadingActions: Array<NativeSwipeAction> = emptyArray()
    set(value) { field = value; rebuildTrays() }
  var trailingActions: Array<NativeSwipeAction> = emptyArray()
    set(value) { field = value; rebuildTrays() }
  var actionWidthDp = 76.0
    set(value) { field = value; refreshTrayGeometry() }
  var labelFontSizeSp = 13.0
    set(value) { field = value; rebuildTrays() }
  var fullSwipeLeading = true
  var fullSwipeTrailing = true
  var fullSwipeThreshold = 0.55
  var closeOnScroll = true
  var disabled = false
    set(value) {
      field = value
      if (value && openEdge != SwipeEdge.NONE) {
        setOpenEdge(SwipeEdge.NONE, animated = !reducedMotion, notify = false, fromUser = false)
      }
    }
  var reducedMotion = false
  var springDurationSec = 0.3
  var springDampingRatio = 0.86
  var collapseDurationSec = 0.25

  var onOpenChange: ((SwipeEdge, Boolean) -> Unit)? = null
  var onAction: ((String, String, SwipeEdge) -> Unit)? = null
  var onCollapseComplete: ((String) -> Unit)? = null

  private var openEdge = SwipeEdge.NONE
  private var settleGeneration = 0
  private var currentOffset = 0f
  private var dragStartOffset = 0f
  private var downX = 0f
  private var downY = 0f
  private var dragging = false
  private var activeDragEdge = SwipeEdge.NONE
  private var fullSwipeArmed = false
  private var collapsed = false
  private var velocityTracker: VelocityTracker? = null
  private var settleAnimator: ValueAnimator? = null
  private var collapseAnimator: ValueAnimator? = null
  private var collapseNotified = false
  private var collapseActionId = ""
  private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
  private val density = resources.displayMetrics.density
  private val screenLocationAtOpen = IntArray(2)
  private val currentScreenLocation = IntArray(2)
  private var scrollListenerAttached = false

  private val scrollListener = ViewTreeObserver.OnScrollChangedListener {
    if (!closeOnScroll || openEdge == SwipeEdge.NONE || dragging || collapsed) return@OnScrollChangedListener
    getLocationOnScreen(currentScreenLocation)
    val dx = (currentScreenLocation[0] - screenLocationAtOpen[0]).toFloat()
    val dy = (currentScreenLocation[1] - screenLocationAtOpen[1]).toFloat()
    if (hypot(dx, dy) > 2f * density) {
      setOpenEdge(SwipeEdge.NONE, animated = !reducedMotion, notify = true, fromUser = false)
    }
  }

  init {
    clipChildren = true
    clipToPadding = true
    leadingTray.visibility = GONE
    trailingTray.visibility = GONE
    addView(leadingTray)
    addView(trailingTray)
    addView(contentContainer)

    accessibilityDelegate = object : AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        if (disabled || collapsed) return
        var index = 0
        for (action in leadingActions) {
          info.addAction(AccessibilityNodeInfo.AccessibilityAction(ACTION_BASE + index, action.label))
          index++
        }
        for (action in trailingActions) {
          info.addAction(AccessibilityNodeInfo.AccessibilityAction(ACTION_BASE + index, action.label))
          index++
        }
      }

      override fun performAccessibilityAction(host: View, action: Int, args: Bundle?): Boolean {
        if (disabled || collapsed || !host.isAttachedToWindow) return super.performAccessibilityAction(host, action, args)
        val idx = action - ACTION_BASE
        if (idx >= 0) {
          if (idx < leadingActions.size) {
            invokeAction(leadingActions[idx], "accessibility", SwipeEdge.LEADING)
            return true
          }
          val trailingIdx = idx - leadingActions.size
          if (trailingIdx in trailingActions.indices) {
            invokeAction(trailingActions[trailingIdx], "accessibility", SwipeEdge.TRAILING)
            return true
          }
        }
        return super.performAccessibilityAction(host, action, args)
      }
    }
  }

  private val isRTL: Boolean
    get() = layoutDirection == LAYOUT_DIRECTION_RTL

  private fun directionSign(edge: SwipeEdge): Float = when (edge) {
    SwipeEdge.LEADING -> if (isRTL) -1f else 1f
    SwipeEdge.TRAILING -> if (isRTL) 1f else -1f
    SwipeEdge.NONE -> 0f
  }

  private fun edgeForOffset(offset: Float): SwipeEdge {
    if (offset == 0f) return SwipeEdge.NONE
    return if (isRTL) {
      if (offset < 0f) SwipeEdge.LEADING else SwipeEdge.TRAILING
    } else {
      if (offset > 0f) SwipeEdge.LEADING else SwipeEdge.TRAILING
    }
  }

  private fun actionsFor(edge: SwipeEdge): Array<NativeSwipeAction> = when (edge) {
    SwipeEdge.LEADING -> leadingActions
    SwipeEdge.TRAILING -> trailingActions
    SwipeEdge.NONE -> emptyArray()
  }

  private data class SwipeActionSlotPlan(val visibleCount: Int, val trayWidth: Float, val slotWidth: Float)

  /** Mirrors planSwipeActionSlots. Visible tiles stay at least 44 dp unless the row itself is narrower. */
  private fun planSwipeActionSlots(actionCount: Int, rowWidth: Float): SwipeActionSlotPlan {
    if (actionCount <= 0 || rowWidth <= 0f) return SwipeActionSlotPlan(0, 0f, 0f)
    val minimum = 44f * density
    val extent = max(minimum, actionWidthDp.toFloat() * density)
    val cap = rowWidth * 0.82f
    val preferred = actionCount * extent
    if (preferred <= cap) return SwipeActionSlotPlan(actionCount, preferred, extent)
    val fitted = max(1, (rowWidth / minimum).toInt())
    val visibleCount = min(actionCount, fitted)
    val minimumTray = visibleCount * minimum
    val trayWidth = min(rowWidth, max(minimumTray, min(cap, rowWidth)))
    return SwipeActionSlotPlan(visibleCount, trayWidth, trayWidth / visibleCount)
  }

  private fun trayWidthPx(edge: SwipeEdge): Float {
    return planSwipeActionSlots(actionsFor(edge).size, width.toFloat()).trayWidth
  }

  private fun fullSwipeEnabled(edge: SwipeEdge): Boolean = when (edge) {
    SwipeEdge.LEADING -> fullSwipeLeading && leadingActions.isNotEmpty()
    SwipeEdge.TRAILING -> fullSwipeTrailing && trailingActions.isNotEmpty()
    SwipeEdge.NONE -> false
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (!scrollListenerAttached) {
      viewTreeObserver.addOnScrollChangedListener(scrollListener)
      scrollListenerAttached = true
    }
  }

  override fun onDetachedFromWindow() {
    settleAnimator?.cancel()
    collapseAnimator?.cancel()
    dismissOverflow()
    if (collapsed) notifyCollapseComplete(collapseActionId)
    velocityTracker?.recycle()
    velocityTracker = null
    if (scrollListenerAttached && viewTreeObserver.isAlive) {
      viewTreeObserver.removeOnScrollChangedListener(scrollListener)
      scrollListenerAttached = false
    }
    SwipeActionsCoordinator.didClose(this, groupId)
    super.onDetachedFromWindow()
  }

  /**
   * Trays are plain views, so the renderer's child ViewState cast must not run here.
   * The content group shares this row's state so its Nitro children still measure.
   */
  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val state = tag as? ViewState
    if (state != null && contentContainer.tag !== state) contentContainer.tag = state
    val width = measuredAxis(widthMeasureSpec, state?.layoutFrame?.width)
    val height = measuredAxis(heightMeasureSpec, state?.layoutFrame?.height)
    setMeasuredDimension(width, height)
    val exactW = MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY)
    val exactH = MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY)
    leadingTray.measure(exactW, exactH)
    trailingTray.measure(exactW, exactH)
    contentContainer.measure(exactW, exactH)
  }

  private fun measuredAxis(spec: Int, frame: Double?): Int {
    if (MeasureSpec.getMode(spec) == MeasureSpec.UNSPECIFIED && frame != null) {
      return (frame * density).roundToInt().coerceAtLeast(0)
    }
    return MeasureSpec.getSize(spec).coerceAtLeast(0)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    val w = right - left
    val h = bottom - top
    contentContainer.layout(0, 0, w, h)
    contentContainer.translationX = currentOffset
    layoutTrays()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w != oldw) refreshTrayGeometry()
  }

  private fun refreshTrayGeometry() {
    if (openEdge != SwipeEdge.NONE && !dragging && !collapsed) {
      setOpenEdge(openEdge, animated = false, notify = false, fromUser = false)
    } else {
      layoutTrays()
    }
  }

  private fun rebuildTrays() {
    dismissOverflow()
    leadingTray.removeAllViews()
    trailingTray.removeAllViews()
    leadingButtons = leadingActions.map { action ->
      createActionButton(action, SwipeEdge.LEADING).also { leadingTray.addView(it) }
    }
    trailingButtons = trailingActions.map { action ->
      createActionButton(action, SwipeEdge.TRAILING).also { trailingTray.addView(it) }
    }
    leadingOverflow = leadingActions.firstOrNull()?.let { createOverflowButton(it, SwipeEdge.LEADING, leadingTray) }
    trailingOverflow = trailingActions.firstOrNull()?.let { createOverflowButton(it, SwipeEdge.TRAILING, trailingTray) }
    refreshTrayGeometry()
  }

  private fun createOverflowButton(action: NativeSwipeAction, edge: SwipeEdge, tray: FrameLayout): View {
    return android.widget.Button(context).apply {
      text = "⋯"
      contentDescription = overflowLabel
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, 0)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
      setTextColor(selectionColor(action.foregroundColor))
      setBackgroundColor(selectionColor(action.backgroundColor))
      val feedback = TypedValue()
      if (context.theme.resolveAttribute(android.R.attr.selectableItemBackground, feedback, true)) {
        foreground = context.getDrawable(feedback.resourceId)
      }
      visibility = GONE
      setOnClickListener { showOverflow(this, edge) }
      tray.addView(this)
    }
  }

  private fun showOverflow(anchor: View, edge: SwipeEdge) {
    if (disabled || collapsed || openEdge != edge) return
    val actions = actionsFor(edge)
    val slots = planSwipeActionSlots(actions.size, width.toFloat()).visibleCount
    if (actions.size <= slots) return
    dismissOverflow()
    val hidden = actions.drop(max(0, slots - 1))
    overflowMenu = PopupMenu(context, anchor).apply {
      hidden.forEachIndexed { index, action -> menu.add(0, index, index, action.label) }
      setOnMenuItemClickListener { item ->
        if (openEdge != edge || disabled || collapsed) return@setOnMenuItemClickListener false
        invokeAction(hidden[item.itemId], "tap", edge)
        true
      }
      setOnDismissListener { if (overflowMenu === this) overflowMenu = null }
      show()
    }
  }

  private fun dismissOverflow() {
    overflowMenu?.dismiss()
    overflowMenu = null
  }

  private fun createActionButton(action: NativeSwipeAction, edge: SwipeEdge): View {
    val bg = selectionColor(action.backgroundColor)
    val fg = selectionColor(action.foregroundColor)
    val button = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(bg)
      setPadding((6 * density).roundToInt(), 0, (6 * density).roundToInt(), 0)
      isClickable = true
      isFocusable = true
      contentDescription = action.label
      setOnClickListener { invokeAction(action, "tap", edge) }
    }
    val iconName = action.icon
    if (!iconName.isNullOrEmpty()) {
      val iconSize = (max(18.0, labelFontSizeSp + 6.0) * density).roundToInt()
      button.addView(
        SwipeGlyphView(context, iconName, fg),
        LinearLayout.LayoutParams(iconSize, iconSize).apply {
          bottomMargin = (3 * density).roundToInt()
        },
      )
    }
    val label = TextView(context).apply {
      text = action.label
      setTextColor(fg)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, max(11f, labelFontSizeSp.toFloat()))
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
      gravity = Gravity.CENTER
    }
    button.addView(label)
    return button
  }

  private fun layoutTrays() {
    val w = width
    val h = height
    if (w <= 0 || h <= 0) return

    val active = edgeForOffset(currentOffset)
    val revealed = abs(currentOffset).roundToInt()

    val showLeading = active == SwipeEdge.LEADING && leadingButtons.isNotEmpty() && revealed > 0
    val showTrailing = active == SwipeEdge.TRAILING && trailingButtons.isNotEmpty() && revealed > 0

    leadingTray.visibility = if (showLeading) VISIBLE else GONE
    leadingTray.importantForAccessibility =
      if (openEdge == SwipeEdge.LEADING && leadingButtons.isNotEmpty()) IMPORTANT_FOR_ACCESSIBILITY_YES
      else IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS

    trailingTray.visibility = if (showTrailing) VISIBLE else GONE
    trailingTray.importantForAccessibility =
      if (openEdge == SwipeEdge.TRAILING && trailingButtons.isNotEmpty()) IMPORTANT_FOR_ACCESSIBILITY_YES
      else IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS

    if (showLeading) {
      val left = if (isRTL) w - revealed else 0
      leadingTray.measure(
        MeasureSpec.makeMeasureSpec(revealed, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY),
      )
      leadingTray.layout(left, 0, left + revealed, h)
      layoutButtons(leadingButtons, leadingOverflow, revealed, h, SwipeEdge.LEADING, fullSwipeArmed && activeDragEdge == SwipeEdge.LEADING)
    }
    if (showTrailing) {
      val left = if (isRTL) 0 else w - revealed
      trailingTray.measure(
        MeasureSpec.makeMeasureSpec(revealed, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY),
      )
      trailingTray.layout(left, 0, left + revealed, h)
      layoutButtons(trailingButtons, trailingOverflow, revealed, h, SwipeEdge.TRAILING, fullSwipeArmed && activeDragEdge == SwipeEdge.TRAILING)
    }
  }

  private fun layoutButtons(buttons: List<View>, overflow: View?, w: Int, h: Int, edge: SwipeEdge, armed: Boolean) {
    val count = buttons.size
    if (count == 0 || w <= 0) return
    val plan = planSwipeActionSlots(count, width.toFloat())
    val visible = max(plan.visibleCount, 1)
    val hasOverflow = count > visible
    val directCount = if (hasOverflow) visible - 1 else visible
    overflow?.visibility = if (hasOverflow && !armed) VISIBLE else GONE
    if (armed) {
      buttons.forEachIndexed { index, view ->
        if (index == 0) {
          view.measure(
            MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY),
          )
          view.layout(0, 0, w, h)
          view.alpha = 1f
          view.isFocusable = true
          view.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
          view.bringToFront()
        } else {
          view.alpha = 0f
          view.isFocusable = false
          view.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        }
      }
      return
    }
    val slotW = if (plan.slotWidth > 0f) plan.slotWidth else w.toFloat() / visible
    val anchorOnRight = (edge == SwipeEdge.TRAILING && !isRTL) || (edge == SwipeEdge.LEADING && isRTL)
    fun place(view: View, index: Int) {
      val slot = if (anchorOnRight) visible - 1 - index else index
      val left = (slot * slotW).roundToInt()
      val right = ((slot + 1) * slotW).roundToInt().coerceAtLeast(left + 1)
      view.measure(
        MeasureSpec.makeMeasureSpec(right - left, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY),
      )
      view.layout(left, 0, right, h)
    }
    if (hasOverflow && overflow != null) place(overflow, directCount)
    buttons.forEachIndexed { index, view ->
      if (index >= directCount) {
        view.alpha = 0f
        view.isFocusable = false
        view.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        view.layout(0, 0, 0, 0)
      } else {
        place(view, index)
        view.alpha = 1f
        view.isFocusable = true
        view.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
      }
    }
  }

  private fun isPointOnContent(x: Float): Boolean {
    val contentLeft = currentOffset
    val contentRight = contentLeft + width
    return x in contentLeft..contentRight
  }

  override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
    if (disabled || collapsed) return false
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        downX = event.x
        downY = event.y
        dragStartOffset = currentOffset
        dragging = false
        fullSwipeArmed = false
        settleAnimator?.cancel()
        velocityTracker?.recycle()
        velocityTracker = VelocityTracker.obtain().also { it.addMovement(event) }
        return false
      }
      MotionEvent.ACTION_MOVE -> {
        val dx = event.x - downX
        val dy = event.y - downY
        if (abs(dx) > touchSlop && abs(dx) > abs(dy) * 1.15f) {
          val intended = edgeForOffset(dx)
          if (openEdge != SwipeEdge.NONE || actionsFor(intended).isNotEmpty()) {
            dragging = true
            activeDragEdge = openEdge
            parent?.requestDisallowInterceptTouchEvent(true)
            SwipeActionsCoordinator.willOpen(this, groupId)
            return true
          }
        }
        return false
      }
      MotionEvent.ACTION_UP -> {
        // Tap on the shifted content while open closes the row instead of activating row click.
        if (openEdge != SwipeEdge.NONE && !dragging && isPointOnContent(event.x)) {
          setOpenEdge(SwipeEdge.NONE, animated = !reducedMotion, notify = true, fromUser = true)
          return true
        }
        return false
      }
    }
    return false
  }

  override fun onTouchEvent(event: MotionEvent): Boolean {
    if (disabled || collapsed) return false
    velocityTracker?.addMovement(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> return true
      MotionEvent.ACTION_MOVE -> {
        val dx = event.x - downX
        if (!dragging) {
          val dy = event.y - downY
          if (abs(dx) > touchSlop && abs(dx) > abs(dy) * 1.15f) {
            dragging = true
            parent?.requestDisallowInterceptTouchEvent(true)
            SwipeActionsCoordinator.willOpen(this, groupId)
          } else {
            return true
          }
        }
        val raw = dragStartOffset + dx
        val targetEdge = edgeForOffset(raw)
        val hasActions = actionsFor(targetEdge).isNotEmpty()
        val displayed = if (!hasActions) {
          val sign = if (raw >= 0f) 1f else -1f
          updateFullSwipeArmed(false)
          sign * min(rubberBand(abs(raw), 28f * density), 18f * density)
        } else {
          activeDragEdge = targetEdge
          val tray = trayWidthPx(targetEdge)
          val absRaw = abs(raw)
          val sign = directionSign(targetEdge)
          if (absRaw <= tray) {
            updateFullSwipeArmed(false)
            sign * absRaw
          } else {
            val overshoot = absRaw - tray
            val limit = max(width - tray, 60f * density)
            val triggerDistance = max(tray + 44f * density, width * fullSwipeThreshold.toFloat())
            updateFullSwipeArmed(fullSwipeEnabled(targetEdge) && absRaw >= triggerDistance)
            sign * (tray + rubberBand(overshoot, limit))
          }
        }
        applyOffset(displayed)
        return true
      }
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
        val cancelled = event.actionMasked == MotionEvent.ACTION_CANCEL
        val velocityX = velocityTracker?.let {
          it.computeCurrentVelocity(1000)
          it.xVelocity
        } ?: 0f
        velocityTracker?.recycle()
        velocityTracker = null
        val wasDragging = dragging
        dragging = false

        if (!cancelled && wasDragging && fullSwipeArmed) {
          val edge = activeDragEdge
          val primary = actionsFor(edge).firstOrNull()
          fullSwipeArmed = false
          if (primary != null) {
            finishFullSwipe(primary, edge)
            return true
          }
        }
        fullSwipeArmed = false
        if (!wasDragging && !cancelled && openEdge != SwipeEdge.NONE && isPointOnContent(event.x)) {
          setOpenEdge(SwipeEdge.NONE, animated = !reducedMotion, notify = true, fromUser = true)
          return true
        }
        val targetEdge = settleEdge(if (cancelled) 0f else velocityX)
        setOpenEdge(targetEdge, animated = !reducedMotion, notify = true, fromUser = true)
        return true
      }
    }
    return super.onTouchEvent(event)
  }

  private fun updateFullSwipeArmed(next: Boolean) {
    if (next == fullSwipeArmed) return
    fullSwipeArmed = next
    val feedback = if (next) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) HapticFeedbackConstants.CONFIRM
      else HapticFeedbackConstants.LONG_PRESS
    } else {
      HapticFeedbackConstants.CLOCK_TICK
    }
    performHapticFeedback(feedback)
    layoutTrays()
  }

  private fun settleEdge(velocityX: Float): SwipeEdge {
    val projected = currentOffset + velocityX * 0.14f
    val candidate = edgeForOffset(projected)
    val tray = trayWidthPx(candidate)
    if (tray <= 0f) return SwipeEdge.NONE
    val directionalVelocity = velocityX * directionSign(candidate)
    return if (abs(currentOffset) >= tray * 0.42f || (abs(currentOffset) > 16f * density && directionalVelocity > 320f * density)) {
      candidate
    } else {
      SwipeEdge.NONE
    }
  }

  private fun rubberBand(overshoot: Float, dimension: Float): Float {
    if (overshoot <= 0f || dimension <= 0f) return 0f
    val c = 0.55f
    return (1f - (1f / ((overshoot * c / dimension) + 1f))) * dimension
  }

  private fun applyOffset(offset: Float) {
    currentOffset = offset
    contentContainer.translationX = offset
    layoutTrays()
  }

  fun closeFromCoordinator() {
    if (openEdge == SwipeEdge.NONE && currentOffset == 0f) return
    setOpenEdge(SwipeEdge.NONE, animated = !reducedMotion, notify = true, fromUser = false)
  }

  fun setOpenEdge(edge: SwipeEdge, animated: Boolean, notify: Boolean, fromUser: Boolean) {
    settleGeneration += 1
    val resolved = if (actionsFor(edge).isEmpty()) SwipeEdge.NONE else edge
    val targetOffset = if (resolved == SwipeEdge.NONE) 0f else directionSign(resolved) * trayWidthPx(resolved)
    val changed = openEdge != resolved
    if (changed) dismissOverflow()
    openEdge = resolved

    if (resolved != SwipeEdge.NONE) {
      SwipeActionsCoordinator.willOpen(this, groupId)
      getLocationOnScreen(screenLocationAtOpen)
    } else {
      SwipeActionsCoordinator.didClose(this, groupId)
    }

    settleAnimator?.cancel()
    val durationMs = (springDurationSec * 1000).toLong()
    if (animated && !reducedMotion && durationMs > 0L) {
      val interpolator = if (springDampingRatio < 1.0) {
        OvershootInterpolator((1.0 - springDampingRatio).toFloat() * 0.8f)
      } else {
        DecelerateInterpolator()
      }
      settleAnimator = ValueAnimator.ofFloat(currentOffset, targetOffset).apply {
        duration = durationMs
        this.interpolator = interpolator
        addUpdateListener { applyOffset(it.animatedValue as Float) }
        start()
      }
    } else {
      applyOffset(targetOffset)
    }

    if (notify && changed) {
      onOpenChange?.invoke(resolved, fromUser)
    }
  }

  private fun invokeAction(action: NativeSwipeAction, trigger: String, edge: SwipeEdge) {
    if (disabled || collapsed) return
    // Let JS own preventDefault() gating; JS immediately calls collapse() or setOpenEdge on accept.
    onAction?.invoke(action.id, trigger, edge)
  }

  /** After an accepted full swipe, settle on the open tray when JS neither closed nor collapsed the row. */
  private fun finishFullSwipe(action: NativeSwipeAction, edge: SwipeEdge) {
    val generation = settleGeneration
    invokeAction(action, "full-swipe", edge)
    if (!collapsed && settleGeneration == generation) {
      setOpenEdge(edge, animated = !reducedMotion, notify = true, fromUser = true)
    }
  }

  fun runCollapse(actionId: String, edge: SwipeEdge? = null) {
    if (collapsed) return
    collapsed = true
    dismissOverflow()
    settleAnimator?.cancel()
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    collapseNotified = false
    collapseActionId = actionId
    SwipeActionsCoordinator.didClose(this, groupId)
    val durationMs = if (reducedMotion) 0L else (collapseDurationSec * 1000).toLong()
    if (durationMs <= 0L || !isLaidOut || parent == null || !isAttachedToWindow) {
      alpha = 0f
      applyOffset(0f)
      notifyCollapseComplete(actionId)
      return
    }
    val slideEdge = edge ?: if (openEdge != SwipeEdge.NONE) openEdge else SwipeEdge.TRAILING
    val exitOffset = directionSign(slideEdge) * max(width.toFloat(), 1f)
    collapseAnimator?.cancel()
    collapseAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = min(durationMs, 160L)
      interpolator = DecelerateInterpolator()
      val startOffset = currentOffset
      addUpdateListener { anim ->
        val t = anim.animatedValue as Float
        applyOffset(startOffset + (exitOffset - startOffset) * t)
        alpha = 1f - t
      }
      addListener(object : AnimatorListenerAdapter() {
        private var cancelled = false
        override fun onAnimationCancel(animation: Animator) {
          cancelled = true
        }
        override fun onAnimationEnd(animation: Animator) {
          if (!cancelled && collapsed) notifyCollapseComplete(actionId)
        }
      })
      start()
    }
  }

  // The renderer and list data source own row layout after the exit animation.
  private fun notifyCollapseComplete(actionId: String) {
    if (collapseNotified) return
    collapseNotified = true
    onCollapseComplete?.invoke(actionId)
  }

  fun resetCollapse() {
    collapseAnimator?.cancel()
    collapseNotified = false
    collapsed = false
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_YES
    alpha = 1f
    setOpenEdge(SwipeEdge.NONE, animated = false, notify = false, fromUser = false)
  }

  companion object {
    private const val ACTION_BASE = 0x01030000
  }
}

class HybridNativeSwipeActions private constructor(
  private val view: SwipeActionsGroup,
  override val nativeState: ViewState,
) : HybridNativeSwipeActionsSpec(), NativeView, ViewOperations by nativeState {
  override var label: String = ""
    set(value) { field = value; view.contentDescription = value.ifEmpty { null } }
  override var overflowLabel: String = "More actions"
    set(value) { field = value; view.overflowLabel = value }
  override var groupId: String = "default"
    set(value) { field = value; view.groupId = value }
  override var leadingActions: Array<NativeSwipeAction> = emptyArray()
    set(value) { field = value; view.leadingActions = value }
  override var trailingActions: Array<NativeSwipeAction> = emptyArray()
    set(value) { field = value; view.trailingActions = value }
  override var actionWidth: Double = 76.0
    set(value) { field = value; view.actionWidthDp = max(44.0, value) }
  override var labelFontSize: Double = 13.0
    set(value) { field = value; view.labelFontSizeSp = max(11.0, value) }
  override var fullSwipeLeading: Boolean = true
    set(value) { field = value; view.fullSwipeLeading = value }
  override var fullSwipeTrailing: Boolean = true
    set(value) { field = value; view.fullSwipeTrailing = value }
  override var fullSwipeThreshold: Double = 0.55
    set(value) { field = value; view.fullSwipeThreshold = value.coerceIn(0.35, 0.9) }
  override var closeOnScroll: Boolean = true
    set(value) { field = value; view.closeOnScroll = value }
  override var disabled: Boolean = false
    set(value) { field = value; view.disabled = value }
  override var reducedMotion: Boolean = false
    set(value) { field = value; view.reducedMotion = value }
  override var springDuration: Double = 0.3
    set(value) { field = value; view.springDurationSec = max(0.0, value) }
  override var springDampingRatio: Double = 0.86
    set(value) { field = value; view.springDampingRatio = value.coerceIn(0.5, 1.0) }
  override var collapseDuration: Double = 0.25
    set(value) { field = value; view.collapseDurationSec = max(0.0, value) }

  override var onOpenChange: Callback<(SwipeEdge, Boolean) -> Unit>? = null
  override var onAction: Callback<(String, String, SwipeEdge) -> Unit>? = null
  override var onCollapseComplete: Callback<(String) -> Unit>? = null

  init {
    nativeState.bind(this)
    view.onOpenChange = { edge, fromUser -> runCatching { onOpenChange?.callSync(edge, fromUser) } }
    view.onAction = { id, trigger, edge -> runCatching { onAction?.callSync(id, trigger, edge) } }
    view.onCollapseComplete = { id -> runCatching { onCollapseComplete?.callSync(id) } }
  }

  override fun appendChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    view.contentContainer.addView(state.view)
    state.parentReference = this
  }

  override fun insertBefore(child: HybridViewSpec, beforeChild: HybridViewSpec) {
    if (child === beforeChild) return
    val state = ViewState.of(child)
    (state.view.parent as? ViewGroup)?.removeView(state.view)
    view.contentContainer.addView(
      state.view,
      view.contentContainer.indexOfChild(ViewState.of(beforeChild).view),
    )
    state.parentReference = this
  }

  override fun removeChild(child: HybridViewSpec) {
    val state = ViewState.of(child)
    view.contentContainer.removeView(state.view)
    state.parentReference = null
  }

  override fun setOpenEdge(edge: SwipeEdge, animated: Boolean) {
    view.setOpenEdge(edge, animated = animated, notify = false, fromUser = false)
  }

  override fun collapse(actionId: String) {
    view.runCollapse(actionId)
  }

  override fun resetCollapse() {
    view.resetCollapse()
  }

  companion object : HybridNativeSwipeActionsSpec.Companion {
    override fun constructor(): HybridNativeSwipeActions {
      val view = SwipeActionsGroup(AndroidHost.context)
      return HybridNativeSwipeActions(view, ViewState(view))
    }
  }
}
