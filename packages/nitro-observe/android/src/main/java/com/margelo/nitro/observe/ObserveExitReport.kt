package com.margelo.nitro.observe

// Turns a process exit kept by Android (ApplicationExitInfo, read by ObserveExits on API 30+) into
// a crash report. Plain JVM only: the Android layer copies the fields it needs into ObserveExit.

internal enum class ObserveExitReason(val wire: String) {
  CRASH("crash"),
  CRASH_NATIVE("crash_native"),
  ANR("anr"),
  LOW_MEMORY("low_memory"),
}

internal class ObserveExit(
  val pid: Int,
  /** Unix time in milliseconds. */
  val timestamp: Long,
  val reason: ObserveExitReason,
  /** The tombstone protobuf (native crash, API 31+) or the ANR dump, at most 512 KiB. */
  val trace: ByteArray?,
)

internal object ObserveExitReport {
  const val MAX_TRACE_BYTES = 512 * 1024

  /** Builds the report; `session` is the attributed session or null. */
  fun report(exit: ObserveExit, session: ObserveSessionRecord?, appPackage: String): ObserveCrashReport {
    val base = ObserveCrashReport(
      kind = ObserveCrashKind.NATIVE_CRASH,
      bundle = session?.bundle ?: ObserveBundle.UNKNOWN,
      appVersion = session?.appVersion,
      buildNumber = session?.buildNumber,
      osVersion = session?.osVersion,
      attributed = session != null,
    )
    val trace = exit.trace
    return when (exit.reason) {
      // The chained uncaught-exception hook records the JVM stack; this is the fallback without it.
      ObserveExitReason.CRASH -> base.copy(exceptionType = "UncaughtException")
      ObserveExitReason.CRASH_NATIVE -> {
        val tombstone = trace?.let { ObserveTraces.tombstone(it, appPackage) }
        val signal = tombstone?.signalName ?: tombstone?.signalNumber?.let { "SIG$it" }
        base.copy(
          exceptionType = signal ?: "NativeCrash",
          exceptionCode = tombstone?.codeName,
          signal = signal,
          message = tombstone?.abortMessage,
          frames = tombstone?.frames ?: emptyList(),
        )
      }
      ObserveExitReason.ANR -> base.copy(
        kind = ObserveCrashKind.ANR,
        exceptionType = "ANR",
        frames = trace?.let { ObserveTraces.anrFrames(String(it, Charsets.UTF_8), appPackage) } ?: emptyList(),
      )
      ObserveExitReason.LOW_MEMORY -> base.copy(kind = ObserveCrashKind.LOW_MEMORY, exceptionType = "LowMemoryKill")
    }
  }
}
