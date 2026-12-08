package com.margelo.nitro.uikit

import android.graphics.Color
import android.os.Build
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.Menu
import android.view.View
import android.widget.PopupMenu
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeMenu private constructor(
  private val trigger: PresentationButton,
  override val nativeState: ViewState,
) : HybridNativeMenuSpec(), NativeView, ViewOperations by nativeState {
  override var label = ""
  override var name = ""
  override var cancelLabel = ""
  override var contextTrigger = false
  override var disabled = false
  override var dark = false
  override var textColor: Double? = null
  override var fontSize = 17.0
  override var fontAsset: String? = null
  override var fontWeight: String? = null
  override var onIntrinsicSizeChange: Callback<() -> Unit>? = null
  override var nodes: Array<MenuNode> = emptyArray()
  override var animatePresentation = true
  override var onShow: Callback<() -> Unit>? = null
  override var onDismiss: Callback<() -> Unit>? = null
  override var onPressItem: Callback<(String) -> Unit>? = null

  private var popup: PopupMenu? = null

  init {
    nativeState.bind(this)
    trigger.contentSizeChanged = { runCatching { onIntrinsicSizeChange?.callSync() } }
    trigger.gravity = Gravity.CENTER_VERTICAL or Gravity.START
    trigger.isAllCaps = false
    trigger.setOnClickListener {
      if (!contextTrigger && showMenu()) runCatching { onShow?.callSync() }
    }
    trigger.setOnLongClickListener {
      if (!contextTrigger || !showMenu()) return@setOnLongClickListener false
      runCatching { onShow?.callSync() }
      true
    }
    trigger.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) = Unit
      override fun onViewDetachedFromWindow(view: View) { hideMenu() }
    })
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    trigger.updateTitle(label, fontSize, textColor, fontAsset, fontWeight)
    trigger.contentDescription = label
    trigger.isEnabled = !disabled
    if (disabled) hideMenu()
  }

  override fun showMenu(): Boolean {
    if (disabled || !trigger.isAttachedToWindow) return false
    if (popup != null) return true
    val entries = nodes
    if (entries.none { it.kind == "item" }) return false
    val theme = if (dark) android.R.style.Theme_Material else android.R.style.Theme_Material_Light
    val menu = PopupMenu(ContextThemeWrapper(AndroidHost.activity, theme), trigger)
    val byParent = entries.withIndex().groupBy { it.value.parent.toInt() }
    fun addNodes(target: Menu, parent: Int, group: Int) {
      for ((index, node) in byParent[parent].orEmpty()) {
        val identifier = index + 1
        when (node.kind) {
          "group" -> {
            if (node.label.isNotEmpty()) target.add(identifier, identifier, identifier, node.label).isEnabled = false
            addNodes(target, index, identifier)
          }
          "submenu" -> {
            val submenu = target.addSubMenu(group, identifier, identifier, node.label)
            submenu.item.isEnabled = !node.disabled
            addNodes(submenu, index, group)
          }
          else -> {
            val title = if (node.destructive) SpannableString(node.label).apply {
              val color = if (dark) Color.rgb(255, 138, 128) else Color.rgb(180, 35, 24)
              setSpan(ForegroundColorSpan(color), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else node.label
            target.add(group, identifier, identifier, title).apply {
              isEnabled = !node.disabled
              isCheckable = node.selected
              isChecked = node.selected
            }
          }
        }
      }
    }
    addNodes(menu.menu, -1, 0)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) menu.menu.setGroupDividerEnabled(true)
    menu.setOnMenuItemClickListener { item ->
      val choice = entries.getOrNull(item.itemId - 1) ?: return@setOnMenuItemClickListener false
      if (disabled || choice.disabled || choice.kind != "item") return@setOnMenuItemClickListener false
      runCatching { onPressItem?.callSync(choice.id) }
      true
    }
    menu.setOnDismissListener {
      if (popup === menu) {
        popup = null
        runCatching { onDismiss?.callSync() }
        trigger.requestFocus()
      }
    }
    popup = menu
    menu.show()
    return true
  }

  override fun hideMenu() {
    popup?.dismiss()
  }

  companion object : HybridNativeMenuSpec.Companion {
    override fun constructor(): HybridNativeMenu {
      val button = PresentationButton(AndroidHost.context)
      return HybridNativeMenu(button, measuredPresentationButton(button))
    }
  }
}
