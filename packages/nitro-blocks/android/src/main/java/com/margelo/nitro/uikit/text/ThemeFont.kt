package com.margelo.nitro.uikit

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.res.Resources
import android.graphics.Typeface
import android.os.Build
import android.util.Log
import java.io.File

private val reportedMissingFonts = mutableSetOf<String>()

/** Resolves the same font resource name used by NitroUI's renderer. */
internal fun themeTypeface(context: Context, asset: String?, weight: String?): Typeface {
  if (asset != null) {
    val debuggable = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
    if (debuggable) {
      // Debug bundles register their fonts in the renderer's cache before rendering.
      val file = File(context.cacheDir, "fonts/$asset")
      if (asset == file.name && file.isFile) {
        try {
          return Typeface.createFromFile(file)
        } catch (_: RuntimeException) {
          // Try the packaged font before falling back to the system face.
        }
      }
    }
    val resources = context.resources
    val id = resources.getIdentifier(asset, "font", context.packageName)
    if (id != 0) {
      try {
        return resources.getFont(id)
      } catch (_: Resources.NotFoundException) {
        // Use the system face when the current build has no matching resource.
      }
    }
    if (debuggable && reportedMissingFonts.add(asset)) {
      Log.w("NitroUIThemeFont", "Font asset $asset could not be loaded. Import the font and rebuild the app.")
    }
  }
  val numericWeight = when (weight) {
    "medium" -> 500
    "semibold" -> 600
    "bold" -> 700
    else -> 400
  }
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
    Typeface.create(Typeface.DEFAULT, numericWeight, false)
  } else {
    Typeface.defaultFromStyle(if (numericWeight >= 600) Typeface.BOLD else Typeface.NORMAL)
  }
}
