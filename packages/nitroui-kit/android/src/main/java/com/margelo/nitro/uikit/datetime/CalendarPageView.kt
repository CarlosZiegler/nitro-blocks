package com.margelo.nitro.uikit

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Bundle
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityEvent
import androidx.core.view.ViewCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.CollectionInfoCompat
import androidx.core.view.accessibility.AccessibilityNodeInfoCompat.CollectionItemInfoCompat
import androidx.customview.widget.ExploreByTouchHelper
import kotlin.math.floor
import kotlin.math.roundToInt

/** What a page asks of the calendar host. */
internal interface CalendarPageHost {
  val model: CalendarModel

  fun activate(day: Int, origin: String)

  /** Moves keyboard focus to a day on another page. */
  fun focusDay(day: Int)

  /** Moves keyboard focus by whole pages (PageUp, PageDown). */
  fun stepPage(day: Int, delta: Int)

  /** A day another page asked this page to focus once it gains focus, or [CALENDAR_NONE]. */
  fun takePendingFocus(page: CalendarPage): Int
}

/** One month or one week, drawn on a canvas, with one virtual accessibility node per day. */
@SuppressLint("ViewConstructor")
internal class CalendarPageView(context: Context, private val host: CalendarPageHost) : View(context) {
  val page = CalendarPage()
  private val helper = PageAccessibility()
  private var pressedIndex = -1
  private val bounds = Rect()

  init {
    isFocusable = true
    ViewCompat.setAccessibilityDelegate(this, helper)
  }

  fun bind() {
    helper.invalidateRoot()
    requestLayout()
    invalidate()
  }

  fun refresh() {
    invalidate()
    helper.invalidateRoot()
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val width = MeasureSpec.getSize(widthMeasureSpec)
    val height = host.model.pageHeight(page).roundToInt()
    setMeasuredDimension(width, resolveSize(height, heightMeasureSpec))
  }

  override fun onDraw(canvas: Canvas) {
    val model = host.model
    val width = width.toFloat()
    if (width <= 0f) return
    val column = width / 7f
    var top = 0f
    if (model.showsMonthTitles && model.layout != CALENDAR_WEEK) {
      model.drawTitle(canvas, page.title, width)
      top += model.titleRow
    }
    if (model.showsWeekdays && model.layout != CALENDAR_MONTHS) {
      model.drawWeekdays(canvas, top, width)
      top += model.weekdayRow
    }
    model.drawBand(canvas, page, top, width)
    val focusedIndex = if (isFocused) helper.keyboardFocusedVirtualViewId else -1
    for (index in 0 until page.dayCount) {
      val cell = page.lead + index
      val row = cell / 7
      val column0 = cell % 7
      val visual = if (model.rtl) 6 - column0 else column0
      model.drawDay(
        canvas,
        page.firstDay + index,
        page.dayOfMonth(index),
        (visual + 0.5f) * column,
        top + row * model.dayRow,
        column,
        index == focusedIndex,
      )
    }
  }

  private fun indexAt(x: Float, y: Float): Int {
    val model = host.model
    val top = model.gridTop()
    if (y < top || width <= 0) return if (y >= 0f && model.showsMonthTitles && model.layout != CALENDAR_WEEK && y < model.titleRow) TITLE_ID else -1
    val row = floor((y - top) / model.dayRow).toInt()
    val visual = floor(x / (width / 7f)).toInt().coerceIn(0, 6)
    val column = if (model.rtl) 6 - visual else visual
    val index = row * 7 + column - page.lead
    return if (row in 0 until page.rows && index in 0 until page.dayCount) index else -1
  }

  private fun cellBounds(index: Int, out: Rect) {
    val model = host.model
    val column = width / 7f
    val cell = page.lead + index
    val logical = cell % 7
    val visual = if (model.rtl) 6 - logical else logical
    val top = model.gridTop() + (cell / 7) * model.dayRow
    out.set(
      (visual * column).roundToInt(),
      top.roundToInt(),
      ((visual + 1) * column).roundToInt(),
      (top + model.dayRow).roundToInt(),
    )
  }

  private fun isActivatable(day: Int): Boolean = !host.model.isDisabled(day) && !host.model.isUnavailable(day)

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean {
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        pressedIndex = indexAt(event.x, event.y)
        return true
      }
      MotionEvent.ACTION_UP -> {
        val index = indexAt(event.x, event.y)
        if (index >= 0 && index == pressedIndex && index != TITLE_ID) {
          val day = page.firstDay + index
          if (isActivatable(day)) {
            performClick()
            host.activate(day, "touch")
          }
        }
        pressedIndex = -1
        return true
      }
      MotionEvent.ACTION_CANCEL -> pressedIndex = -1
    }
    return true
  }

  override fun performClick(): Boolean {
    super.performClick()
    return true
  }

  // Keyboard

  override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
    val model = host.model
    val focused = helper.keyboardFocusedVirtualViewId
    val day = if (focused in 0 until page.dayCount) page.firstDay + focused else CALENDAR_NONE
    val step = when (keyCode) {
      KeyEvent.KEYCODE_DPAD_LEFT -> if (model.rtl) 1 else -1
      KeyEvent.KEYCODE_DPAD_RIGHT -> if (model.rtl) -1 else 1
      KeyEvent.KEYCODE_DPAD_UP -> -7
      KeyEvent.KEYCODE_DPAD_DOWN -> 7
      else -> 0
    }
    if (step != 0) {
      if (day == CALENDAR_NONE) focusInitialDay() else moveFocus(day + step)
      return true
    }
    when (keyCode) {
      KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_PAGE_DOWN -> {
        host.stepPage(if (day == CALENDAR_NONE) page.firstDay else day, if (keyCode == KeyEvent.KEYCODE_PAGE_UP) -1 else 1)
        return true
      }
      KeyEvent.KEYCODE_MOVE_HOME, KeyEvent.KEYCODE_MOVE_END -> {
        if (day != CALENDAR_NONE) {
          val column = (page.lead + day - page.firstDay) % 7
          moveFocus(if (keyCode == KeyEvent.KEYCODE_MOVE_HOME) day - column else day + 6 - column)
        }
        return true
      }
      KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_SPACE -> {
        if (day != CALENDAR_NONE && isActivatable(day)) host.activate(day, "keyboard")
        return day != CALENDAR_NONE
      }
    }
    return super.onKeyDown(keyCode, event)
  }

  private fun moveFocus(day: Int) {
    if (page.contains(day)) focusIndex(day - page.firstDay) else host.focusDay(day)
  }

  fun focusIndex(index: Int) {
    if (index !in 0 until page.dayCount) return
    helper.requestKeyboardFocusForVirtualView(index)
    cellBounds(index, bounds)
    requestRectangleOnScreen(bounds, false)
    invalidate()
  }

  private fun focusInitialDay() {
    val model = host.model
    val pending = host.takePendingFocus(page)
    val candidates = intArrayOf(
      pending,
      if (model.range) model.rangeStart else model.selected.firstOrNull() ?: CALENDAR_NONE,
      model.today,
    )
    val day = candidates.firstOrNull { it != CALENDAR_NONE && page.contains(it) } ?: page.firstDay
    focusIndex(day - page.firstDay)
  }

  override fun onFocusChanged(gainFocus: Boolean, direction: Int, previouslyFocusedRect: Rect?) {
    super.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
    if (gainFocus) {
      if (!isInTouchMode) focusInitialDay()
    } else {
      helper.onFocusChanged(false, direction, previouslyFocusedRect)
    }
    invalidate()
  }

  /** Called by the host after it scrolled here for a keyboard move. */
  fun takeFocus() {
    if (isFocused) {
      val pending = host.takePendingFocus(page)
      if (pending != CALENDAR_NONE && page.contains(pending)) focusIndex(pending - page.firstDay)
    } else {
      requestFocus()
    }
  }

  // Accessibility

  override fun dispatchHoverEvent(event: MotionEvent): Boolean =
    helper.dispatchHoverEvent(event) || super.dispatchHoverEvent(event)

  private inner class PageAccessibility : ExploreByTouchHelper(this@CalendarPageView) {
    private val nodeBounds = Rect()

    override fun getVirtualViewAt(x: Float, y: Float): Int {
      val index = indexAt(x, y)
      return if (index == TITLE_ID || index >= 0) index else INVALID_ID
    }

    override fun getVisibleVirtualViews(virtualViewIds: MutableList<Int>) {
      val model = host.model
      if (model.showsMonthTitles && model.layout != CALENDAR_WEEK) virtualViewIds.add(TITLE_ID)
      for (index in 0 until page.dayCount) virtualViewIds.add(index)
    }

    override fun onPopulateNodeForHost(node: AccessibilityNodeInfoCompat) {
      node.setCollectionInfo(CollectionInfoCompat.obtain(page.rows, 7, false, CollectionInfoCompat.SELECTION_MODE_NONE))
    }

    override fun onPopulateNodeForVirtualView(virtualViewId: Int, node: AccessibilityNodeInfoCompat) {
      val model = host.model
      if (virtualViewId == TITLE_ID) {
        node.contentDescription = page.title
        node.isHeading = true
        nodeBounds.set(0, 0, width.coerceAtLeast(1), model.titleRow.roundToInt().coerceAtLeast(1))
        @Suppress("DEPRECATION")
        node.setBoundsInParent(nodeBounds)
        return
      }
      if (virtualViewId !in 0 until page.dayCount) {
        node.contentDescription = ""
        nodeBounds.set(0, 0, 1, 1)
        @Suppress("DEPRECATION")
        node.setBoundsInParent(nodeBounds)
        return
      }
      val day = page.firstDay + virtualViewId
      val cell = page.lead + virtualViewId
      val enabled = isActivatable(day)
      val selected = model.isCircle(day)
      node.className = "android.widget.Button"
      node.contentDescription = model.dayLabel(day)
      node.isEnabled = enabled
      node.isSelected = selected
      node.isFocusable = true
      node.setCollectionItemInfo(CollectionItemInfoCompat.obtain(cell / 7, 1, cell % 7, 1, false, selected))
      if (enabled) {
        node.isClickable = true
        node.addAction(AccessibilityNodeInfoCompat.ACTION_CLICK)
      }
      cellBounds(virtualViewId, nodeBounds)
      @Suppress("DEPRECATION")
      node.setBoundsInParent(nodeBounds)
    }

    override fun onPerformActionForVirtualView(virtualViewId: Int, action: Int, arguments: Bundle?): Boolean {
      if (action != AccessibilityNodeInfoCompat.ACTION_CLICK || virtualViewId !in 0 until page.dayCount) return false
      val day = page.firstDay + virtualViewId
      if (!isActivatable(day)) return false
      host.activate(day, "accessibility")
      sendEventForVirtualView(virtualViewId, AccessibilityEvent.TYPE_VIEW_CLICKED)
      return true
    }

    override fun onVirtualViewKeyboardFocusChanged(virtualViewId: Int, hasFocus: Boolean) {
      invalidate()
    }
  }

  private companion object {
    const val TITLE_ID = 1000
  }
}
