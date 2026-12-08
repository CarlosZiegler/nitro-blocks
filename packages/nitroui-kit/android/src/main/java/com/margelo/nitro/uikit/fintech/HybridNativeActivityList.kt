package com.margelo.nitro.uikit

import android.content.Context
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.icu.text.BreakIterator
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.StateListDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.ColorUtils
import androidx.core.view.ViewCompat
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

private class ActivityRow(context: Context) : LinearLayout(context) {
  private val mark = TextView(context)
  private val graphemes = BreakIterator.getCharacterInstance()
  private val pressedTint = ColorDrawable()
  private val pressOverlay = StateListDrawable().apply {
    addState(intArrayOf(android.R.attr.state_pressed), pressedTint)
    addState(intArrayOf(), ColorDrawable(Color.TRANSPARENT))
  }
  private val logo = ActivityLogo(context)
  private val badge = View(context)
  private val title = TextView(context)
  private val status = TextView(context)
  private val amount = TextView(context)
  private val secondary = TextView(context)
  var record: ActivityRecord? = null
    private set

  init {
    orientation = HORIZONTAL
    gravity = Gravity.CENTER_VERTICAL
    minimumHeight = context.fintechDp(62)
    val horizontal = context.fintechDp(12)
    val vertical = context.fintechDp(8)
    setPaddingRelative(horizontal, vertical, horizontal, vertical)
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
    descendantFocusability = FOCUS_BLOCK_DESCENDANTS
    foreground = pressOverlay

    val markSize = context.fintechDp(40)
    val badgeSize = context.fintechDp(10)
    val emblem = FrameLayout(context)
    emblem.addView(mark, FrameLayout.LayoutParams(markSize, markSize))
    emblem.addView(logo, FrameLayout.LayoutParams(markSize, markSize))
    emblem.addView(badge, FrameLayout.LayoutParams(badgeSize, badgeSize, Gravity.BOTTOM or Gravity.END))
    mark.gravity = Gravity.CENTER
    mark.textSize = 17f
    mark.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    logo.background = fintechShape(radius = context.fintechDp(12).toFloat())
    logo.clipToOutline = true
    val labels = LinearLayout(context).apply { orientation = VERTICAL; addView(title); addView(status) }
    val amounts = LinearLayout(context).apply { orientation = VERTICAL; gravity = Gravity.END; addView(amount); addView(secondary) }
    title.textSize = 15f
    title.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    status.textSize = 12f
    amount.textSize = 15f
    amount.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    secondary.textSize = 12f
    for (text in listOf(amount, secondary)) {
      text.fontFeatureSettings = "tnum"
      text.gravity = Gravity.END
    }
    arrayOf(emblem, labels, amounts, title, status, mark, badge, amount, secondary).forEach {
      it.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
    addView(emblem, LayoutParams(markSize, markSize).apply { marginEnd = horizontal })
    addView(labels, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = horizontal })
    addView(amounts, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT))
  }

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    val maximum = (MeasureSpec.getSize(widthMeasureSpec) * 0.48f).toInt()
    if (maximum > 0 && amount.maxWidth != maximum) {
      amount.maxWidth = maximum
      secondary.maxWidth = maximum
    }
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  fun bind(item: ActivityRecord, theme: ActivityAppearance?, selectable: Boolean) {
    record = item
    val fg = theme?.let { selectionColor(it.foreground) } ?: Color.BLACK
    val muted = theme?.let { selectionColor(it.muted) } ?: Color.GRAY
    val signal = when (item.status) {
      "completed" -> theme?.success
      "pending" -> theme?.warning
      "failed" -> theme?.danger
      else -> theme?.muted
    }
    val bg = theme?.let { selectionColor(it.background) } ?: Color.TRANSPARENT
    setBackgroundColor(bg)
    val highlight = (theme?.highlightOpacity ?: 0.0).coerceIn(0.0, 1.0)
    pressedTint.color = ColorUtils.setAlphaComponent(fg, (highlight * 255).toInt())
    pressOverlay.setExitFadeDuration(((theme?.pressRelease ?: 0.0) * 1000).toInt().coerceAtLeast(0))
    val soft = theme?.let { selectionColor(it.surface) } ?: Color.TRANSPARENT
    mark.background = fintechShape(soft, context.fintechDp(12).toFloat())
    mark.text = item.logo ?: item.title.trim().let { title ->
      graphemes.setText(title)
      val end = graphemes.next()
      if (end == BreakIterator.DONE) "" else title.substring(0, end)
    }
    mark.setTextColor(fg)
    logo.bind(item.logoUrl)
    badge.background = fintechShape(signal?.let(::selectionColor) ?: muted, context.fintechDp(5).toFloat()).apply {
      setStroke(context.fintechDp(1), bg)
    }
    badge.visibility = if (item.status.isEmpty()) GONE else VISIBLE
    title.text = item.title
    title.setTextColor(fg)
    status.text = item.subtitle
    status.setTextColor(muted)
    status.visibility = if (item.subtitle.isEmpty()) GONE else VISIBLE
    amount.text = item.amount
    amount.setTextColor(if (item.cancelled) muted else if (item.positive) theme?.let { selectionColor(it.success) } ?: fg else fg)
    secondary.text = item.secondaryAmount
    secondary.setTextColor(muted)
    secondary.visibility = if (item.secondaryAmount.isEmpty()) GONE else VISIBLE
    for (text in listOf(amount, secondary)) {
      val flags = text.paintFlags and Paint.STRIKE_THRU_TEXT_FLAG.inv()
      text.paintFlags = if (item.cancelled) flags or Paint.STRIKE_THRU_TEXT_FLAG else flags
    }
    contentDescription = listOf(item.title, item.subtitle, item.amount, item.secondaryAmount)
      .filter { it.isNotEmpty() }.joinToString(", ")
    setSelectable(selectable)
  }

  fun setSelectable(selectable: Boolean) {
    isClickable = selectable
    isFocusable = selectable
  }

  override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
    super.onInitializeAccessibilityNodeInfo(info)
    info.className = if (isClickable) "android.widget.Button" else "android.widget.TextView"
  }

  fun recycle() { logo.reset(); record = null }

  override fun onDetachedFromWindow() { logo.reset(); super.onDetachedFromWindow() }
  override fun onAttachedToWindow() { super.onAttachedToWindow(); record?.let { logo.bind(it.logoUrl) } }
}

private data class ActivityEntry(val header: Int, val id: String, val label: String, val item: ActivityRecord?)

private class ActivityViewport(context: Context) : FrameLayout(context) {
  private val recycler = RecyclerView(context)
  private val manager = LinearLayoutManager(context)
  private val sticky = dateHeader()
  private var entries = emptyList<ActivityEntry>()
  private var sections = emptyArray<ActivitySectionOrder>()
  private val rows = HashMap<String, ActivityRecord>()
  private var reportedTail: Pair<String, Int>? = null
  private var checkingEnd = false
  private val positions = HashMap<String, Int>()
  var appearance: ActivityAppearance? = null
    set(value) {
      if (field == value) return
      field = value
      recycler.contentDescription = value?.label
      setBackgroundColor(value?.let { selectionColor(it.background) } ?: Color.TRANSPARENT)
      adapter.notifyDataSetChanged()
      bindHeader(sticky, sticky.text.toString())
      refreshHeader()
    }
  var select: ((String) -> Unit)? = null
    set(value) {
      val changed = (field == null) != (value == null)
      field = value
      if (changed) {
        for (index in 0 until recycler.childCount) {
          (recycler.getChildAt(index) as? ActivityRow)?.setSelectable(value != null)
        }
        adapter.notifyItemRangeChanged(0, entries.size, selectionPayload)
      }
    }
  var endReached: (() -> Unit)? = null
    set(value) { field = value; checkEnd() }
  private val selectionPayload = Any()

  private class Holder(view: View) : RecyclerView.ViewHolder(view)

  private val adapter = object : RecyclerView.Adapter<Holder>() {
    override fun getItemCount() = entries.size
    override fun getItemViewType(position: Int) = if (entries[position].item == null) 0 else 1
    override fun onCreateViewHolder(parent: ViewGroup, type: Int): Holder {
      val view = if (type == 0) dateHeader() else ActivityRow(context).apply {
        setOnClickListener { record?.let { select?.invoke(it.id) } }
      }
      view.layoutParams = RecyclerView.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)
      return Holder(view)
    }
    override fun onBindViewHolder(holder: Holder, position: Int) {
      val entry = entries[position]
      val view = holder.itemView
      if (view is ActivityRow && entry.item != null) view.bind(entry.item, appearance, select != null)
      else if (view is TextView) bindHeader(view, entry.label)
    }
    override fun onBindViewHolder(holder: Holder, position: Int, payloads: MutableList<Any>) {
      if (payloads.isNotEmpty() && payloads.all { it === selectionPayload }) {
        (holder.itemView as? ActivityRow)?.setSelectable(select != null)
      } else {
        super.onBindViewHolder(holder, position, payloads)
      }
    }

    override fun onViewRecycled(holder: Holder) {
      (holder.itemView as? ActivityRow)?.recycle()
      super.onViewRecycled(holder)
    }
  }

  init {
    recycler.layoutManager = manager
    recycler.adapter = adapter
    recycler.itemAnimator = null
    addView(recycler, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(sticky, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    sticky.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    sticky.visibility = GONE
    recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
      override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
        refreshHeader()
        checkEnd()
      }
    })
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    refreshHeader()
    checkEnd()
  }

  fun updateData(order: Array<ActivitySectionOrder>?, changes: Array<ActivityRecord>, removals: Array<String>) {
    removals.forEach(rows::remove)
    changes.forEach { rows[it.id] = it }
    if (order == null) {
      val updated = entries.toMutableList()
      val changedPositions = changes.mapNotNull { row ->
        positions[row.id]?.also { position ->
          updated[position] = updated[position].copy(item = row)
        }
      }
      entries = updated
      changedPositions.forEach { adapter.notifyItemChanged(it) }
      return
    }

    sections = order
    positions.clear()
    val previous = entries
    val next = buildList<ActivityEntry> {
      for (section in sections) {
        val header = size
        add(ActivityEntry(header, section.id, section.label, null))
        for (id in section.rowIds) {
          val row = rows[id] ?: continue
          positions[id] = size
          add(ActivityEntry(header, row.id, "", row))
        }
      }
    }
    val diff = DiffUtil.calculateDiff(object : DiffUtil.Callback() {
      override fun getOldListSize() = previous.size
      override fun getNewListSize() = next.size
      override fun areItemsTheSame(old: Int, new: Int): Boolean =
        previous[old].id == next[new].id && (previous[old].item == null) == (next[new].item == null)
      override fun areContentsTheSame(old: Int, new: Int): Boolean =
        previous[old].label == next[new].label && previous[old].item == next[new].item
    })
    entries = next
    diff.dispatchUpdatesTo(adapter)
    refreshHeader()
    checkEnd()
  }

  private fun checkEnd() {
    if (endReached == null || checkingEnd || !isAttachedToWindow) return
    checkingEnd = true
    post {
      checkingEnd = false
      if (!isAttachedToWindow) return@post
      val callback = endReached ?: return@post
      val last = sections.lastOrNull()?.rowIds?.lastOrNull() ?: return@post
      val visible = manager.findLastVisibleItemPosition()
      if (visible == RecyclerView.NO_POSITION || visible < entries.size - 3) return@post
      val tail = last to rows.size
      if (reportedTail != tail) {
        reportedTail = tail
        callback()
      }
    }
  }

  fun scrollTo(id: String, animated: Boolean): Boolean {
    val position = positions[id] ?: return false
    val visible = manager.findFirstVisibleItemPosition()
    if (animated && kotlin.math.abs(position - visible) < 70) recycler.smoothScrollToPosition(position)
    else manager.scrollToPositionWithOffset(position, sticky.height)
    return true
  }

  private fun dateHeader() = TextView(context).apply {
    val gutter = context.fintechDp(12)
    val vertical = context.fintechDp(7)
    textSize = 13f
    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    setPaddingRelative(gutter, vertical, gutter, vertical)
    ViewCompat.setAccessibilityHeading(this, true)
  }

  private fun bindHeader(view: TextView, label: String) {
    if (view.text.toString() != label) view.text = label
    view.setTextColor(appearance?.let { selectionColor(it.muted) } ?: Color.GRAY)
    view.setBackgroundColor(appearance?.let { selectionColor(it.background) } ?: Color.WHITE)
  }

  private fun refreshHeader() {
    val first = manager.findFirstVisibleItemPosition()
    val entry = entries.getOrNull(first)
    if (entry == null || (entry.item == null && (manager.findViewByPosition(first)?.top ?: 0) >= 0)) {
      sticky.visibility = GONE
      return
    }
    val header = entries[entry.header]
    if (sticky.visibility != VISIBLE || sticky.text.toString() != header.label) bindHeader(sticky, header.label)
    sticky.visibility = VISIBLE
    var nextHeaderTop = sticky.height
    for (index in 0 until recycler.childCount) {
      val child = recycler.getChildAt(index)
      val position = recycler.getChildAdapterPosition(child)
      if (position > first && position < entries.size && entries[position].item == null) {
        nextHeaderTop = child.top
        break
      }
    }
    sticky.translationY = minOf(0, nextHeaderTop - sticky.height).toFloat()
  }
}

class HybridNativeActivityList private constructor(
  private val list: ActivityViewport,
  override val nativeState: ViewState,
) : HybridNativeActivityListSpec(), NativeView, ViewOperations by nativeState {
  override var appearance: ActivityAppearance? = null
    set(value) { field = value; list.appearance = value }
  override var onSelect: Callback<(String) -> Unit>? = null
    set(value) {
      field = value
      list.select = value?.let { callback -> { id -> runCatching { callback.callSync(id) }; Unit } }
    }

  override var onEndReached: Callback<() -> Unit>? = null
    set(value) {
      field = value
      list.endReached = value?.let { callback -> { runCatching { callback.callSync() }; Unit } }
    }

  override fun updateData(order: Array<ActivitySectionOrder>?, changes: Array<ActivityRecord>, removals: Array<String>) =
    list.updateData(order, changes, removals)

  override fun scrollTo(id: String, animated: Boolean) = list.scrollTo(id, animated)
  init { nativeState.bind(this) }

  companion object : HybridNativeActivityListSpec.Companion {
    override fun constructor(): HybridNativeActivityList {
      val list = ActivityViewport(selectionContext())
      return HybridNativeActivityList(list, ViewState(list))
    }
  }
}
