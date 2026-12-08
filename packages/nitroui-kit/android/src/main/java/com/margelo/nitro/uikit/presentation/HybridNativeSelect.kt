package com.margelo.nitro.uikit

import android.app.AlertDialog
import android.content.DialogInterface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState

class HybridNativeSelect private constructor(
  private val trigger: PresentationButton,
  override val nativeState: ViewState,
) : HybridNativeSelectSpec(), NativeView, ViewOperations by nativeState {
  override var open = false
  override var disabled = false
  override var label = ""
  override var hint: String? = null
  override var displayValue = ""
  override var textColor: Double? = null
  override var fontSize = 17.0
  override var fontAsset: String? = null
  override var fontWeight: String? = null
  override var onIntrinsicSizeChange: Callback<() -> Unit>? = null
  override var selection: String? = null
  override var choices: Array<SelectChoice> = emptyArray()
  override var doneLabel = ""
  override var cancelLabel = ""
  override var dark = false
  override var animatePresentation = true
  override var onOpen: Callback<() -> Unit>? = null
  override var onClose: Callback<() -> Unit>? = null
  override var onSelect: Callback<(String) -> Unit>? = null

  private var dialog: AlertDialog? = null
  private var renderedChoices: List<SelectChoice> = emptyList()
  private var renderedSelection: String? = null
  private var selected = -1

  init {
    nativeState.bind(this)
    trigger.contentSizeChanged = { runCatching { onIntrinsicSizeChange?.callSync() } }
    trigger.gravity = Gravity.CENTER_VERTICAL or Gravity.START
    trigger.isAllCaps = false
    trigger.setOnClickListener { if (!disabled) runCatching { onOpen?.callSync() } }
    trigger.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) { view.post(::updatePresentation) }
      override fun onViewDetachedFromWindow(view: View) { dismiss() }
    })
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    trigger.updateTitle(displayValue, fontSize, textColor, fontAsset, fontWeight)
    trigger.contentDescription = listOfNotNull(label, displayValue, hint).joinToString(", ")
    trigger.isEnabled = !disabled
    trigger.post(::updatePresentation)
  }

  private fun updatePresentation() {
    if (!open || !trigger.isAttachedToWindow) {
      dismiss()
      return
    }
    val options = choices.toList()
    if (dialog != null) {
      if (renderedChoices == options && renderedSelection == selection) {
        dialog?.getButton(DialogInterface.BUTTON_POSITIVE)?.isEnabled = !disabled && options.any { !it.disabled }
        return
      }
      dismiss()
    }
    val theme = if (dark) android.R.style.Theme_Material_Dialog_Alert else android.R.style.Theme_Material_Light_Dialog_Alert
    val builder = AlertDialog.Builder(AndroidHost.activity, theme)
    val adapter = object : ArrayAdapter<String>(
      builder.context, android.R.layout.select_dialog_singlechoice, options.map { it.label }
    ) {
      override fun areAllItemsEnabled() = options.none { it.disabled }
      override fun isEnabled(position: Int) = !options[position].disabled
      override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
        val row = super.getView(position, convertView, parent)
        row.isEnabled = isEnabled(position)
        return row
      }
    }
    selected = preferredIndex(options)
    val current = builder.setTitle(label)
      .setSingleChoiceItems(adapter, selected) { _, position -> if (adapter.isEnabled(position)) selected = position }
      .setNegativeButton(cancelLabel, null)
      .setPositiveButton(doneLabel, null)
      .create()
    current.setOnCancelListener { runCatching { onClose?.callSync() } }
    current.setOnDismissListener {
      if (dialog === current) dialog = null
      trigger.requestFocus()
    }
    dialog = current
    renderedChoices = options
    renderedSelection = selection
    current.show()
    styleDialogButtons(current, dark)
    if (!animatePresentation) current.window?.setWindowAnimations(0)
    current.getButton(DialogInterface.BUTTON_NEGATIVE).setOnClickListener { runCatching { onClose?.callSync() } }
    current.getButton(DialogInterface.BUTTON_POSITIVE).apply {
      isEnabled = !disabled && selected >= 0
      setOnClickListener {
        if (!disabled) options.getOrNull(selected)?.takeUnless { it.disabled }?.let {
          runCatching { onSelect?.callSync(it.key) }
        }
      }
    }
  }

  private fun preferredIndex(options: List<SelectChoice>): Int {
    val index = options.indexOfFirst { it.key == selection && !it.disabled }
    return if (index >= 0) index else options.indexOfFirst { !it.disabled }
  }

  override fun resetSelection() {
    val current = dialog ?: return
    selected = preferredIndex(renderedChoices)
    current.listView.clearChoices()
    if (selected >= 0) current.listView.setItemChecked(selected, true)
  }

  private fun dismiss() {
    val current = dialog
    dialog = null
    current?.dismiss()
  }

  companion object : HybridNativeSelectSpec.Companion {
    override fun constructor(): HybridNativeSelect {
      val button = PresentationButton(AndroidHost.context)
      return HybridNativeSelect(button, measuredPresentationButton(button))
    }
  }
}
