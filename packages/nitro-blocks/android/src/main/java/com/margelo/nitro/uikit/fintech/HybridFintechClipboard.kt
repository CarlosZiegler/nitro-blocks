package com.margelo.nitro.uikit

import android.content.ClipDescription
import android.os.Build
import android.os.PersistableBundle
import android.content.ClipData
import android.content.ClipboardManager
import com.margelo.nitro.renderer.AndroidHost

class HybridFintechClipboard : HybridFintechClipboardSpec() {
  override fun copy(label: String, value: String): Boolean {
    val manager = AndroidHost.context.getSystemService(ClipboardManager::class.java) ?: return false
    val clip = ClipData.newPlainText(label, value)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      clip.description.extras = PersistableBundle().apply {
        putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
      }
    }
    manager.setPrimaryClip(clip)
    return true
  }

  companion object : HybridFintechClipboardSpec.Companion {
    override fun constructor() = HybridFintechClipboard()
  }
}
