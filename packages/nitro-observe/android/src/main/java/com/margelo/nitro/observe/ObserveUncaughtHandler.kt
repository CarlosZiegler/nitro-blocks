package com.margelo.nitro.observe

import java.util.concurrent.atomic.AtomicBoolean

/**
 * Records an uncaught JVM exception, then always hands it to the handler that was installed before,
 * so the platform (and any other crash SDK) still sees it. Not a signal handler. Plain JVM only.
 */
internal class ObserveUncaughtHandler(
  private val previous: Thread.UncaughtExceptionHandler?,
  private val record: (Throwable) -> Unit,
) : Thread.UncaughtExceptionHandler {
  private val recording = AtomicBoolean(false)

  override fun uncaughtException(thread: Thread, error: Throwable) {
    // Only the first crash is recorded: a failure while recording must not recurse.
    if (recording.compareAndSet(false, true)) {
      try {
        record(error)
      } catch (_: Throwable) {
        // Recording is best effort; the crash itself must proceed.
      }
    }
    if (previous != null) {
      previous.uncaughtException(thread, error)
    } else {
      // The JVM's own behavior without a default handler. ThreadGroup would call this handler again.
      System.err.print("Exception in thread \"${thread.name}\" ")
      error.printStackTrace()
    }
  }
}
