package com.margelo.nitro.observe

import java.net.URI

/** What to do after an ingest response. */
internal data class ObserveUploadOutcome(
  /** Remove the sent events from the queue (accepted, or a poison batch). */
  val removeBatch: Boolean,
  val failures: Int,
  val batchLimit: Int,
  /** Seconds to wait before the next upload, or null to continue right away. */
  val retryAfter: Double?,
)

internal object ObserveUploadPolicy {
  const val BASE_DELAY = 5.0
  const val MAX_DELAY = 30.0 * 60
  const val MAX_BATCH_EVENTS = 50
  const val MAX_BATCH_BYTES = 60 * 1024
  /** The Cloud's `ingestLimits.maxCrashesPerBatch`. */
  const val MAX_BATCH_CRASHES = 10

  /** Exponential backoff from five seconds up to thirty minutes, with jitter over the upper half. */
  fun backoff(failures: Int, random: Double): Double {
    val exponent = (failures - 1).coerceIn(0, 20)
    val ceiling = minOf(BASE_DELAY * Math.pow(2.0, exponent.toDouble()), MAX_DELAY)
    return ceiling / 2 + ceiling / 2 * random.coerceIn(0.0, 1.0)
  }

  /** `status` is null for a network error. `retryAfter` is the parsed Retry-After header. */
  fun outcome(
    status: Int?, retryAfter: Double?, batchCount: Int, batchLimit: Int, failures: Int, random: Double,
  ): ObserveUploadOutcome = when {
    status != null && status in 200..299 ->
      ObserveUploadOutcome(true, 0, minOf(MAX_BATCH_EVENTS, batchLimit * 2), null)
    // The server refused the whole batch; retrying would fail forever.
    status == 400 -> ObserveUploadOutcome(true, failures, batchLimit, null)
    status == 413 && batchCount <= 1 -> ObserveUploadOutcome(true, failures, 1, null)
    status == 413 -> ObserveUploadOutcome(false, failures, maxOf(1, batchCount / 2), null)
    status == 401 || status == 403 -> ObserveUploadOutcome(false, failures + 1, batchLimit, MAX_DELAY)
    status == 429 -> ObserveUploadOutcome(
      false, failures + 1, batchLimit,
      retryAfter?.coerceIn(1.0, MAX_DELAY) ?: backoff(failures + 1, random),
    )
    else -> ObserveUploadOutcome(false, failures + 1, batchLimit, backoff(failures + 1, random))
  }

  /** Retry-After in delta seconds. HTTP dates fall back to the regular backoff. */
  fun parseRetryAfter(value: String?): Double? = value?.trim()?.toIntOrNull()?.takeIf { it >= 0 }?.toDouble()
}

internal data class ObserveResponse(val status: Int?, val retryAfter: Double?)

internal class ObserveUpload(
  val awaitResponse: () -> ObserveResponse,
  val cancel: () -> Unit,
)

/** Prepares a cancellable call. Cancellation before awaiting the response prevents it from starting. */
internal fun interface ObserveTransport {
  fun prepare(url: URI, ingestKey: String, body: ByteArray): ObserveUpload
}
