package com.margelo.nitro.uikit

import android.animation.TimeAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.res.Configuration
import android.graphics.Canvas
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.dynamicanimation.animation.FloatValueHolder
import androidx.dynamicanimation.animation.SpringAnimation
import androidx.dynamicanimation.animation.SpringForce
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.LinearSmoothScroller
import androidx.recyclerview.widget.PagerSnapHelper
import androidx.recyclerview.widget.RecyclerView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.LayoutNode
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import java.time.LocalDate
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/** The pinned weekday row of the `months` layout, with a hairline at its bottom. */
@SuppressLint("ViewConstructor")
private class CalendarWeekdayRow(context: Context, private val model: CalendarModel) : View(context) {
  init {
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), model.weekdayRow.roundToInt())
  }

  override fun onDraw(canvas: Canvas) {
    // Fill only our bounds: the renderer turns off child clipping, so drawColor would paint the sheet.
    model.fillPaint.color = model.surface
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), model.fillPaint)
    model.drawWeekdays(canvas, 0f, width.toFloat())
    val hairline = max(1f, model.density / 2f)
    model.fillPaint.color = model.separator
    canvas.drawRect(0f, height - hairline, width.toFloat(), height.toFloat(), model.fillPaint)
  }
}

/** The host's root: the pinned weekday row over a recycled list of pages. */
@SuppressLint("ViewConstructor")
private class CalendarContainer(context: Context) : FrameLayout(context) {
  val model = CalendarModel(resources)
  val header = CalendarWeekdayRow(context, model)
  val list = RecyclerView(context)
  var configurationChanged: (() -> Unit)? = null

  init {
    addView(list, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(header, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    configurationChanged?.invoke()
  }

  // The renderer turns clipChildren off on host view groups, and a list without padding does not
  // clip its pages, so scrolled pages would paint over the content around the calendar.
  override fun drawChild(canvas: Canvas, child: View, drawingTime: Long): Boolean {
    if (child !== list) return super.drawChild(canvas, child, drawingTime)
    val save = canvas.save()
    return try {
      canvas.clipRect(child.left, child.top, child.right, child.bottom)
      super.drawChild(canvas, child, drawingTime)
    } finally {
      canvas.restoreToCount(save)
    }
  }

  /** Natural height in points for a width in points, identical to iOS. */
  fun naturalHeight(heightLimit: Float, heightMode: Int): Float {
    val density = model.density
    val page = CalendarPage().apply { rows = 6 }
    return when (model.layout) {
      CALENDAR_MONTHS -> if (heightMode != 0 && heightLimit.isFinite()) heightLimit else 480f
      else -> model.pageHeight(page) / density
    }
  }
}

class HybridNativeCalendar private constructor(
  private val container: CalendarContainer,
  override val nativeState: ViewState,
) : HybridNativeCalendarSpec(), NativeView, ViewOperations by nativeState {
  override var layoutMode = "months"
  override var selectionMode = "single"
  override var firstWeekday = 0.0
  override var today = ""
  override var minimum: String? = null
  override var maximum: String? = null
  override var disabledWeekdays = DoubleArray(0)
  override var anchorDate = ""
  override var anchorRevision = 0.0
  override var animateAnchor = false
  override var selectedDates: Array<String> = emptyArray()
  override var rangeStart: String? = null
  override var rangeEnd: String? = null
  override var rangeEndFirst: String? = null
  override var rangeEndLast: String? = null
  override var markDates: Array<String> = emptyArray()
  override var markFlags = DoubleArray(0)
  override var markSubtitles: Array<String> = emptyArray()
  override var markSubtitleColors = DoubleArray(0)
  override var markDotCounts = DoubleArray(0)
  override var markDotColors = DoubleArray(0)
  override var markAccessibility: Array<String> = emptyArray()
  override var marksRevision = -1.0
  override var weekdaySymbols: Array<String> = emptyArray()
  override var weekdayNames: Array<String> = emptyArray()
  override var monthNames: Array<String> = emptyArray()
  override var monthTitlePattern = "{month} {year}"
  override var dayLabelPattern = "{weekday}, {day} {month} {year}"
  override var label = ""
  override var todayLabel = ""
  override var selectedLabel = ""
  override var startLabel = ""
  override var endLabel = ""
  override var inRangeLabel = ""
  override var unavailableLabel = ""
  override var showsWeekdays = true
  override var showsMonthTitles = true
  override var showsSubtitles = false
  override var fontSize = 17.0
  override var accentColor = 0.0
  override var accentForegroundColor = 0.0
  override var rangeColor = 0.0
  override var rangeForegroundColor = 0.0
  override var foregroundColor = 0.0
  override var mutedColor = 0.0
  override var todayColor = 0.0
  override var surfaceColor = 0.0
  override var separatorColor = 0.0
  override var reducedMotion = false
  override var springDuration = 0.4
  override var springDamping = 0.85
  override var onSelectDay: Callback<(date: String, origin: String) -> Unit>? = null
  override var onVisibleRangeChange: Callback<(first: String, last: String) -> Unit>? = null
  override var onPageChange: Callback<(first: String) -> Unit>? = null

  private val model: CalendarModel get() = container.model
  private val list get() = container.list
  private val layoutManager = LinearLayoutManager(container.context, RecyclerView.VERTICAL, false)
  private val snapHelper = PagerSnapHelper()
  private val adapter = PageAdapter()

  private var configured = false
  private var appliedLayout = -1
  private var appliedFirstWeekday = -1
  private var appliedAnchorRevision = Double.NaN
  private var appliedMarksRevision = Double.NaN
  private var lowKey = 0
  private var highKey = 0
  private var pendingFocusDay = CALENDAR_NONE
  /** A jump requested before the list had a size; a zero-size layout would consume it. */
  private var pendingAnchorPosition = RecyclerView.NO_POSITION
  private var anchorShown = false
  private var reportedPage = CALENDAR_NONE
  private var reportedFirst = CALENDAR_NONE
  private var reportedLast = CALENDAR_NONE
  private var circleDays = IntArray(0)
  private var bandStart = CALENDAR_NONE
  private var bandEnd = CALENDAR_NONE
  private val bandHolder = FloatValueHolder(0f)
  private val bandSpring = SpringAnimation(bandHolder).apply {
    spring = SpringForce(0f)
    setMinimumVisibleChange(0.01f)
    addUpdateListener { _, value, _ ->
      model.bandProgress = value
      startTicker()
    }
  }
  private val ticker = TimeAnimator().apply { setTimeListener { _, _, _ -> tick() } }
  private val reportPageRunnable = Runnable { reportPage() }

  /**
   * The renderer lays hosts out through `setFrame`, and a `requestLayout` raised inside the list
   * can stop at an ancestor that already holds a layout request, so a jump or a dataset change
   * would wait for an unrelated traversal. Lay the list out directly instead.
   */
  private val relayout = Runnable {
    if (list.isAttachedToWindow && list.width > 0 && list.height > 0) {
      // A request made from a layout listener is cleared when that layout ends: force this one.
      list.forceLayout()
      list.measure(
        View.MeasureSpec.makeMeasureSpec(list.width, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(list.height, View.MeasureSpec.EXACTLY),
      )
      list.layout(list.left, list.top, list.right, list.bottom)
      reportVisibleRange()
    }
  }

  private fun relayoutList() {
    list.removeCallbacks(relayout)
    list.post(relayout)
  }
  private val reportRangeRunnable = Runnable { reportVisibleRange() }

  init {
    nativeState.bind(this)
    list.layoutManager = layoutManager
    list.itemAnimator = null
    list.adapter = adapter
    list.setHasFixedSize(false)
    list.overScrollMode = View.OVER_SCROLL_NEVER
    list.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ ->
      val position = pendingAnchorPosition
      if (position != RecyclerView.NO_POSITION && list.width > 0 && list.height > 0 && list.childCount > 0) {
        pendingAnchorPosition = RecyclerView.NO_POSITION
        if (layoutManager.findFirstVisibleItemPosition() != position) {
          layoutManager.scrollToPositionWithOffset(position, 0)
          relayoutList()
        }
      }
    }
    list.addOnScrollListener(object : RecyclerView.OnScrollListener() {
      override fun onScrollStateChanged(recyclerView: RecyclerView, newState: Int) {
        if (newState == RecyclerView.SCROLL_STATE_IDLE) reportPage()
      }

      override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
        list.removeCallbacks(reportRangeRunnable)
        list.post(reportRangeRunnable)
      }
    })
    container.configurationChanged = {
      if (model.updateMetrics(container.resources)) {
        nativeState.layoutNode.markDirty()
        adapter.notifyDataSetChanged()
        relayoutList()
      }
      refreshPages()
    }
    container.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) {
        // The layout direction resolves only once the view is in a window.
        val rtl = container.layoutDirection == View.LAYOUT_DIRECTION_RTL
        if (model.rtl != rtl) {
          model.rtl = rtl
          refreshPages()
        }
      }
      override fun onViewDetachedFromWindow(view: View) {
        list.removeCallbacks(relayout)
        bandSpring.skipToEnd()
        ticker.cancel()
        for (circle in model.circles) {
          circle.spring.cancel()
          circle.day = CALENDAR_NONE
        }
      }
    })
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    val m = model
    val nextLayout = when (layoutMode) {
      "paged" -> CALENDAR_PAGED
      "week" -> CALENDAR_WEEK
      else -> CALENDAR_MONTHS
    }
    val nextFirstWeekday = Math.floorMod(firstWeekday.toInt(), 7)
    val geometryChanged = m.layout != nextLayout || m.showsWeekdays != showsWeekdays ||
      m.showsMonthTitles != showsMonthTitles || m.showsSubtitles != showsSubtitles ||
      m.fontSize != fontSize.toFloat() || m.firstWeekday != nextFirstWeekday

    m.layout = nextLayout
    m.range = selectionMode == "range"
    m.firstWeekday = nextFirstWeekday
    m.today = calendarDay(today)
    m.minimum = calendarDay(minimum)
    m.maximum = calendarDay(maximum)
    var weekdays = 0
    for (weekday in disabledWeekdays) weekdays = weekdays or (1 shl Math.floorMod(weekday.toInt(), 7))
    m.disabledWeekdays = weekdays
    m.selected = IntArray(selectedDates.size) { calendarDay(selectedDates[it]) }.also { it.sort() }
    m.rangeStart = calendarDay(rangeStart)
    m.rangeEnd = calendarDay(rangeEnd)
    m.rangeEndFirst = calendarDay(rangeEndFirst)
    m.rangeEndLast = calendarDay(rangeEndLast)
    m.weekdaySymbols = weekdaySymbols
    m.weekdayNames = weekdayNames
    m.monthNames = monthNames
    m.monthTitlePattern = monthTitlePattern
    m.dayLabelPattern = dayLabelPattern
    m.todayLabel = todayLabel
    m.selectedLabel = selectedLabel
    m.startLabel = startLabel
    m.endLabel = endLabel
    m.inRangeLabel = inRangeLabel
    m.unavailableLabel = unavailableLabel
    m.showsWeekdays = showsWeekdays
    m.showsMonthTitles = showsMonthTitles
    m.showsSubtitles = showsSubtitles
    m.fontSize = fontSize.toFloat()
    m.accent = accentColor.rgbaToArgb()
    m.accentForeground = accentForegroundColor.rgbaToArgb()
    m.rangeFill = rangeColor.rgbaToArgb()
    m.rangeForeground = rangeForegroundColor.rgbaToArgb()
    m.foreground = foregroundColor.rgbaToArgb()
    m.muted = mutedColor.rgbaToArgb()
    m.todayColor = todayColor.rgbaToArgb()
    m.surface = surfaceColor.rgbaToArgb()
    m.separator = separatorColor.rgbaToArgb()
    m.reducedMotion = reducedMotion
    m.rtl = container.layoutDirection == View.LAYOUT_DIRECTION_RTL
    container.contentDescription = label
    if (marksRevision != appliedMarksRevision) {
      appliedMarksRevision = marksRevision
      applyMarks()
    }
    m.updateMetrics(container.resources)

    if (geometryChanged || !configured) {
      nativeState.layoutNode.markDirty()
      applyLayout()
    }
    updateSelectionAnimations(animated = configured)
    val anchor = calendarDay(anchorDate)
    val rangeChanged = updatePageRange(anchor)
    val geometryMoved = appliedLayout != m.layout || appliedFirstWeekday != m.firstWeekday
    appliedLayout = m.layout
    appliedFirstWeekday = m.firstWeekday
    // The first anchor can arrive after the first update; until it is shown, any anchor is a jump.
    if (anchor != CALENDAR_NONE && (!anchorShown || anchorRevision != appliedAnchorRevision || rangeChanged || geometryMoved)) {
      val forced = !anchorShown || rangeChanged || geometryMoved
      appliedAnchorRevision = anchorRevision
      anchorShown = true
      showAnchor(anchor, animateAnchor && !reducedMotion && !forced)
    }
    configured = true
    refreshPages()
  }

  private fun applyMarks() {
    val m = model
    m.markIndex.clear()
    for (index in markDates.indices) {
      val day = calendarDay(markDates[index])
      if (day != CALENDAR_NONE) m.markIndex.put(day, index)
    }
    m.markFlags = IntArray(markFlags.size) { markFlags[it].toInt() }
    m.markSubtitles = markSubtitles
    m.markSubtitleColors = IntArray(markSubtitleColors.size) {
      if (markSubtitleColors[it] == 0.0) 0 else markSubtitleColors[it].rgbaToArgb()
    }
    m.markDotCounts = IntArray(markDotCounts.size) { markDotCounts[it].toInt().coerceAtLeast(0) }
    var offset = 0
    m.markDotStarts = IntArray(m.markDotCounts.size) { index -> offset.also { offset += m.markDotCounts[index] } }
    m.markDotColors = IntArray(markDotColors.size) { markDotColors[it].rgbaToArgb() }
    m.markAccessibility = markAccessibility
  }

  private fun applyLayout() {
    val m = model
    val paging = m.layout != CALENDAR_MONTHS
    layoutManager.orientation = if (paging) RecyclerView.HORIZONTAL else RecyclerView.VERTICAL
    snapHelper.attachToRecyclerView(if (paging) list else null)
    val pinned = m.layout == CALENDAR_MONTHS && m.showsWeekdays
    container.header.visibility = if (pinned) View.VISIBLE else View.GONE
    val params = list.layoutParams as FrameLayout.LayoutParams
    val top = if (pinned) m.weekdayRow.roundToInt() else 0
    if (params.topMargin != top) {
      params.topMargin = top
      list.layoutParams = params
    }
    container.header.requestLayout()
    adapter.notifyDataSetChanged()
    relayoutList()
  }

  // Pages

  private fun keyOf(day: Int): Int {
    val m = model
    return if (m.layout == CALENDAR_WEEK) {
      Math.floorDiv(day - weekRemainder(), 7)
    } else {
      val date = LocalDate.ofEpochDay(day.toLong())
      date.year * 12 + date.monthValue - 1
    }
  }

  /** Epoch days that start a week are all congruent to this modulo 7. */
  private fun weekRemainder(): Int = Math.floorMod(model.firstWeekday - 4, 7)

  private fun describe(key: Int, page: CalendarPage) {
    val m = model
    page.key = key
    if (m.layout == CALENDAR_WEEK) {
      page.week = true
      page.firstDay = key * 7 + weekRemainder()
      page.dayCount = 7
      page.lead = 0
      page.rows = 1
      val first = LocalDate.ofEpochDay(page.firstDay.toLong())
      page.year = first.year
      page.month = first.monthValue
      for (index in 0 until 7) page.weekNumbers[index] = first.plusDays(index.toLong()).dayOfMonth
      page.title = m.title(page.year, page.month)
    } else {
      page.week = false
      val year = Math.floorDiv(key, 12)
      val month = Math.floorMod(key, 12) + 1
      val first = LocalDate.of(year, month, 1)
      page.firstDay = first.toEpochDay().toInt()
      page.dayCount = first.lengthOfMonth()
      page.lead = Math.floorMod(calendarWeekday(page.firstDay) - m.firstWeekday, 7)
      page.rows = (page.lead + page.dayCount + 6) / 7
      page.year = year
      page.month = month
      page.title = m.title(year, month)
    }
  }

  private fun firstDayOf(key: Int): Int = CalendarPage().also { describe(key, it) }.firstDay

  private fun lastDayOf(key: Int): Int = CalendarPage().also { describe(key, it) }.lastDay

  /** Returns true when the page keys changed and the list was reloaded. */
  private fun updatePageRange(anchor: Int): Boolean {
    val m = model
    val span = if (m.layout == CALENDAR_WEEK) WEEK_SPAN else MONTH_SPAN
    val anchorKey = if (anchor != CALENDAR_NONE) keyOf(anchor) else keyOf(m.today.takeIf { it != CALENDAR_NONE } ?: LocalDate.now().toEpochDay().toInt())
    val geometry = appliedLayout != m.layout || appliedFirstWeekday != m.firstWeekday
    val centre = if (!configured || geometry || anchorKey !in lowKey..highKey) anchorKey else (lowKey + highKey) / 2
    var low = if (m.minimum != CALENDAR_NONE) keyOf(m.minimum) else centre - span
    var high = if (m.maximum != CALENDAR_NONE) keyOf(m.maximum) else centre + span
    if (m.minimum == CALENDAR_NONE && m.maximum != CALENDAR_NONE) low = minOf(low, high - span)
    if (m.maximum == CALENDAR_NONE && m.minimum != CALENDAR_NONE) high = maxOf(high, low + span)
    if (high < low) high = low
    if (low == lowKey && high == highKey && configured && !geometry) return false
    lowKey = low
    highKey = high
    adapter.notifyDataSetChanged()
    relayoutList()
    return true
  }

  private fun showAnchor(anchor: Int, animated: Boolean) {
    val position = (keyOf(anchor) - lowKey).coerceIn(0, highKey - lowKey)
    reportedPage = firstDayOf(lowKey + position)
    if (!animated || list.width == 0 || list.height == 0) {
      // Re-applied after the next layout with a size: a zero-size layout consumes a pending jump.
      pendingAnchorPosition = position
      layoutManager.scrollToPositionWithOffset(position, 0)
      relayoutList()
      return
    }
    pendingAnchorPosition = RecyclerView.NO_POSITION
    val current = currentPosition()
    if (current != RecyclerView.NO_POSITION && abs(current - position) > 3) {
      layoutManager.scrollToPositionWithOffset(position + if (position > current) -2 else 2, 0)
      relayout.run()
    }
    list.post {
      val scroller = object : LinearSmoothScroller(list.context) {
        override fun getVerticalSnapPreference(): Int = SNAP_TO_START
        override fun getHorizontalSnapPreference(): Int = SNAP_TO_START
        override fun calculateSpeedPerPixel(displayMetrics: DisplayMetrics): Float =
          if (model.layout == CALENDAR_MONTHS) super.calculateSpeedPerPixel(displayMetrics) else 60f / displayMetrics.densityDpi
      }
      scroller.targetPosition = position
      layoutManager.startSmoothScroll(scroller)
    }
  }

  private fun currentPosition(): Int {
    if (model.layout == CALENDAR_MONTHS) {
      val first = layoutManager.findFirstVisibleItemPosition()
      if (first == RecyclerView.NO_POSITION) return first
      val view = layoutManager.findViewByPosition(first) ?: return first
      // The topmost month, unless less than half of it is still on screen.
      return if (view.bottom < view.height / 2 && first + 1 <= highKey - lowKey) first + 1 else first
    }
    val snapped = snapHelper.findSnapView(layoutManager)?.let(layoutManager::getPosition)
    return snapped ?: layoutManager.findFirstVisibleItemPosition()
  }

  private fun reportPage() {
    val position = currentPosition()
    if (position == RecyclerView.NO_POSITION) return
    val first = firstDayOf(lowKey + position)
    if (first != reportedPage) {
      reportedPage = first
      runCatching { onPageChange?.callSync(calendarDate(first)) }
    }
    reportVisibleRange()
  }

  private fun reportVisibleRange() {
    val firstVisible = layoutManager.findFirstVisibleItemPosition()
    val lastVisible = layoutManager.findLastVisibleItemPosition()
    if (firstVisible == RecyclerView.NO_POSITION || lastVisible == RecyclerView.NO_POSITION) return
    val count = highKey - lowKey
    val first = firstDayOf(lowKey + (firstVisible - 1).coerceIn(0, count))
    val last = lastDayOf(lowKey + (lastVisible + 1).coerceIn(0, count))
    if (first == reportedFirst && last == reportedLast) return
    reportedFirst = first
    reportedLast = last
    runCatching { onVisibleRangeChange?.callSync(calendarDate(first), calendarDate(last)) }
  }

  private fun refreshPages() {
    container.header.invalidate()
    for (index in 0 until list.childCount) (list.getChildAt(index) as? CalendarPageView)?.refresh()
  }

  private fun invalidatePages() {
    for (index in 0 until list.childCount) list.getChildAt(index).invalidate()
  }

  // Page host

  private val pageHost = object : CalendarPageHost {
    override val model: CalendarModel get() = container.model
    override fun activate(day: Int, origin: String) = this@HybridNativeCalendar.activate(day, origin)
    override fun focusDay(day: Int) = this@HybridNativeCalendar.focusDay(day)
    override fun stepPage(day: Int, delta: Int) = this@HybridNativeCalendar.stepPage(day, delta)
    override fun takePendingFocus(page: CalendarPage): Int = this@HybridNativeCalendar.takePendingFocus(page)
  }

  private fun activate(day: Int, origin: String) {
    if (model.isDisabled(day) || model.isUnavailable(day)) return
    runCatching { onSelectDay?.callSync(calendarDate(day), origin) }
  }

  private fun focusDay(day: Int) {
    val target = clampToPages(day)
    val position = keyOf(target) - lowKey
    pendingFocusDay = target
    val view = layoutManager.findViewByPosition(position) as? CalendarPageView
    if (view != null) {
      view.takeFocus()
      return
    }
    layoutManager.scrollToPosition(position)
    relayout.run()
    list.post {
      (layoutManager.findViewByPosition(position) as? CalendarPageView)?.takeFocus()
      list.post(reportPageRunnable)
    }
  }

  private fun stepPage(day: Int, delta: Int) {
    val target = if (model.layout == CALENDAR_WEEK) {
      day + delta * 7
    } else {
      LocalDate.ofEpochDay(day.toLong()).plusMonths(delta.toLong()).toEpochDay().toInt()
    }
    focusDay(target)
  }

  private fun takePendingFocus(page: CalendarPage): Int {
    val day = pendingFocusDay
    if (day == CALENDAR_NONE || !page.contains(day)) return CALENDAR_NONE
    pendingFocusDay = CALENDAR_NONE
    return day
  }

  private fun clampToPages(day: Int): Int {
    val first = firstDayOf(lowKey)
    val last = lastDayOf(highKey)
    return day.coerceIn(first, last)
  }

  // Animation

  private fun stiffness(): Float {
    val duration = springDuration.coerceAtLeast(0.05)
    return ((2 * PI / duration) * (2 * PI / duration)).toFloat()
  }

  private fun damping(): Float = springDamping.toFloat().coerceIn(0.05f, 2f)

  private fun updateSelectionAnimations(animated: Boolean) {
    val m = model
    val next = when {
      m.range -> intArrayOf(m.rangeStart, if (m.rangeStart != CALENDAR_NONE) m.rangeEnd else CALENDAR_NONE)
        .filter { it != CALENDAR_NONE }.distinct().sorted().toIntArray()
      else -> m.selected.distinct().filter { it != CALENDAR_NONE }.toIntArray()
    }
    val previous = circleDays
    circleDays = next
    if (animated) {
      val added = next.filter { previous.binarySearch(it) < 0 }
      val removed = previous.filter { next.binarySearch(it) < 0 }
      if (added.size + removed.size <= CalendarModel.CIRCLE_SLOTS) {
        for (day in added) startCircle(day, appearing = true)
        for (day in removed) startCircle(day, appearing = false)
      } else {
        for (circle in m.circles) {
          circle.spring.cancel()
          circle.day = CALENDAR_NONE
        }
      }
    }
    updateBand(animated)
  }

  private fun startCircle(day: Int, appearing: Boolean) {
    val m = model
    val circle = m.circleOf(day) ?: m.circles.firstOrNull { it.day == CALENDAR_NONE } ?: return
    val from = if (circle.day == day) circle.scale else if (appearing) 0.6f else 1f
    val fromAlpha = if (circle.day == day) circle.alpha else if (appearing) 0f else 1f
    circle.day = day
    circle.appearing = appearing
    // Resume from the current alpha so an interrupted fade continues instead of restarting.
    val progress = if (appearing) fromAlpha else kotlin.math.sqrt((1f - fromAlpha).coerceIn(0f, 1f))
    circle.startedAt = SystemClock.uptimeMillis() - (progress * if (appearing) APPEAR_MS else DISAPPEAR_MS).toLong()
    circle.spring.cancel()
    circle.scale = if (m.reducedMotion) 1f else from
    circle.alpha = fromAlpha
    if (appearing && !m.reducedMotion) {
      circle.spring.spring.stiffness = stiffness()
      circle.spring.spring.dampingRatio = damping()
      circle.holder.value = from
      circle.spring.setStartValue(from)
      circle.spring.animateToFinalPosition(1f)
    }
    startTicker()
  }

  private fun updateBand(animated: Boolean) {
    val m = model
    val complete = m.rangeComplete
    val start = if (complete) m.rangeStart else CALENDAR_NONE
    val end = if (complete) m.rangeEnd else CALENDAR_NONE
    if (start == bandStart && end == bandEnd) return
    val sameStart = start == bandStart && bandEnd != CALENDAR_NONE
    bandStart = start
    bandEnd = end
    if (!complete) {
      bandSpring.cancel()
      m.bandProgress = 0f
      return
    }
    val nights = (end - start).toFloat()
    if (!animated || m.reducedMotion) {
      bandSpring.cancel()
      m.bandProgress = nights
      return
    }
    bandSpring.spring.stiffness = stiffness()
    bandSpring.spring.dampingRatio = damping()
    if (sameStart) {
      // The end moved: extend or shrink from where the band is, keeping the velocity.
      if (!bandSpring.isRunning) {
        bandHolder.value = m.bandProgress
        bandSpring.setStartValue(m.bandProgress)
      }
      bandSpring.animateToFinalPosition(nights)
    } else {
      bandSpring.cancel()
      m.bandProgress = 0f
      bandHolder.value = 0f
      bandSpring.setStartValue(0f)
      bandSpring.animateToFinalPosition(nights)
    }
    startTicker()
  }

  private fun startTicker() {
    if (!ticker.isStarted) ticker.start()
  }

  private fun tick() {
    val m = model
    val now = SystemClock.uptimeMillis()
    var active = bandSpring.isRunning
    for (circle in m.circles) {
      if (circle.day == CALENDAR_NONE) continue
      val elapsed = (now - circle.startedAt).toFloat()
      if (circle.appearing) {
        circle.alpha = (elapsed / APPEAR_MS).coerceIn(0f, 1f)
        circle.scale = if (m.reducedMotion) 1f else circle.holder.value
        if (circle.alpha >= 1f && !circle.spring.isRunning) {
          circle.day = CALENDAR_NONE
          continue
        }
      } else {
        val t = (elapsed / DISAPPEAR_MS).coerceIn(0f, 1f)
        val eased = t * t
        circle.alpha = 1f - eased
        circle.scale = if (m.reducedMotion) 1f else 1f - 0.15f * eased
        if (t >= 1f) {
          circle.day = CALENDAR_NONE
          continue
        }
      }
      active = true
    }
    invalidatePages()
    if (!active) ticker.end()
  }

  // Adapter

  private class PageHolder(val page: CalendarPageView) : RecyclerView.ViewHolder(page)

  private inner class PageAdapter : RecyclerView.Adapter<PageHolder>() {
    override fun getItemCount(): Int = if (configured || highKey > lowKey) highKey - lowKey + 1 else 0

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): PageHolder {
      val page = CalendarPageView(parent.context, pageHost)
      return PageHolder(page)
    }

    override fun onBindViewHolder(holder: PageHolder, position: Int) {
      describe(lowKey + position, holder.page.page)
      val paging = model.layout != CALENDAR_MONTHS
      val height = if (paging) ViewGroup.LayoutParams.MATCH_PARENT else ViewGroup.LayoutParams.WRAP_CONTENT
      val params = holder.page.layoutParams as? RecyclerView.LayoutParams
      if (params == null || params.width != ViewGroup.LayoutParams.MATCH_PARENT || params.height != height) {
        holder.page.layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height)
      }
      holder.page.bind()
    }
  }

  companion object : HybridNativeCalendarSpec.Companion {
    private const val MONTH_SPAN = 1200
    private const val WEEK_SPAN = 5200
    private const val APPEAR_MS = 120f
    private const val DISAPPEAR_MS = 150f

    override fun constructor(): HybridNativeCalendar {
      val container = CalendarContainer(AndroidHost.context)
      val measure = LayoutNode.Measure { width, widthMode, height, heightMode ->
        val model = container.model
        val measuredWidth = if (widthMode == 0 || !width.isFinite()) 7 * 46f * model.scale else width
        val measuredHeight = container.naturalHeight(height, heightMode)
        (measuredWidth.toRawBits().toLong() shl 32) or (measuredHeight.toRawBits().toLong() and 0xffffffffL)
      }
      return HybridNativeCalendar(container, ViewState(container, measure))
    }
  }
}
