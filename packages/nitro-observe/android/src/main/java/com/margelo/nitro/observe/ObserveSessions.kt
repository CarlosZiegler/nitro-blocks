package com.margelo.nitro.observe

// The ring of recent sessions that lets a later process attribute an OS-reported exit to the
// session, bundle and release that crashed. Plain JVM only.

internal data class ObserveSessionRecord(
  val sessionId: String,
  val pid: Int,
  val startedAt: Long,
  val bundle: ObserveBundle,
  val appVersion: String,
  val buildNumber: String,
  val osVersion: String,
  /** A fatal crash is already recorded for this session; OS reports for it are duplicates. */
  val crashed: Boolean = false,
)

internal object ObserveSessions {
  const val HEADER = "nitro-observe-sessions 1\n"
  const val CAPACITY = 16
  private val sources = setOf("embedded", "ota", "unknown")

  /** One tab-separated line per session, oldest first. */
  fun serialized(records: List<ObserveSessionRecord>): ByteArray {
    val text = StringBuilder(HEADER)
    for (record in records.takeLast(CAPACITY)) {
      text.append(
        listOf(
          record.sessionId, record.pid, record.startedAt, record.bundle.source, record.bundle.updateId ?: "",
          record.bundle.sha256 ?: "", record.appVersion, record.buildNumber, record.osVersion, if (record.crashed) 1 else 0,
        ).joinToString("\t"),
      ).append('\n')
    }
    return text.toString().toByteArray(Charsets.UTF_8)
  }

  /** Reads a ring file. Malformed lines and a foreign header are ignored. */
  fun load(data: ByteArray): List<ObserveSessionRecord> {
    val text = String(data, Charsets.UTF_8)
    if (!text.startsWith(HEADER)) return emptyList()
    return text.substring(HEADER.length).split('\n').mapNotNull { line ->
      val parts = line.split('\t')
      if (parts.size != 10 || !ObserveFormat.isUUIDv7(parts[0]) || parts[3] !in sources) return@mapNotNull null
      val pid = parts[1].toIntOrNull() ?: return@mapNotNull null
      val startedAt = parts[2].toLongOrNull() ?: return@mapNotNull null
      ObserveSessionRecord(
        parts[0], pid, startedAt,
        ObserveBundle(parts[3], ObserveFormat.updateId(parts[4].ifEmpty { null }), ObserveFormat.sha256(parts[5].ifEmpty { null })),
        ObserveFormat.versionToken(parts[6]), ObserveFormat.versionToken(parts[7]), ObserveFormat.osVersion(parts[8]),
        parts[9] == "1",
      )
    }.takeLast(CAPACITY)
  }

  /**
   * The session an exit of an earlier process at `at` belongs to: the newest one with the exit's pid
   * that started before it. A process that reloaded its JavaScript runtime has several; the exit ends
   * the last one. Sessions that share a start time (a clock step, a fast reload) go by ring order, the
   * newer one first, as on iOS.
   */
  fun attribute(records: List<ObserveSessionRecord>, pid: Int, at: Long): ObserveSessionRecord? =
    records.filter { it.pid == pid && it.startedAt <= at }.asReversed().maxByOrNull { it.startedAt }
}
