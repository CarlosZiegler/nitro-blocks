package com.margelo.nitro.observe

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.annotation.TargetApi
import java.io.ByteArrayOutputStream
import java.io.InputStream

/** Reads the exits Android kept for this app (API 30+). Older systems report none. */
internal object ObserveExits {
  private const val LIMIT = 16

  fun read(context: Context): List<ObserveExit> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return emptyList()
    val manager = context.getSystemService(ActivityManager::class.java) ?: return emptyList()
    return manager.getHistoricalProcessExitReasons(context.packageName, 0, LIMIT).mapNotNull(::exit)
  }

  @TargetApi(Build.VERSION_CODES.R)
  private fun exit(info: ApplicationExitInfo): ObserveExit? {
    val reason = when (info.reason) {
      ApplicationExitInfo.REASON_CRASH -> ObserveExitReason.CRASH
      ApplicationExitInfo.REASON_CRASH_NATIVE -> ObserveExitReason.CRASH_NATIVE
      ApplicationExitInfo.REASON_ANR -> ObserveExitReason.ANR
      ApplicationExitInfo.REASON_LOW_MEMORY -> ObserveExitReason.LOW_MEMORY
      else -> return null
    }
    // Tombstones are kept for native crashes from API 31; ANR dumps from API 30.
    val hasTrace = reason == ObserveExitReason.ANR ||
      (reason == ObserveExitReason.CRASH_NATIVE && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
    val trace = if (hasTrace) runCatching { info.traceInputStream?.use(::readBounded) }.getOrNull() else null
    return ObserveExit(info.pid, info.timestamp, reason, trace)
  }

  private fun readBounded(input: InputStream): ByteArray {
    val output = ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (output.size() < ObserveExitReport.MAX_TRACE_BYTES) {
      val count = input.read(buffer, 0, minOf(buffer.size, ObserveExitReport.MAX_TRACE_BYTES - output.size()))
      if (count < 0) break
      output.write(buffer, 0, count)
    }
    return output.toByteArray()
  }
}
