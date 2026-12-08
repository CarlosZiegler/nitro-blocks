package com.margelo.nitro.observe

// Parsers for the traces Android keeps with a process exit (ApplicationExitInfo.getTraceInputStream):
// the Tombstone protobuf of a native crash (API 31+) and the text dump of an ANR. Plain JVM only.
// Both are defensive: unknown fields are skipped and malformed input yields fewer frames, never an error.

/** A minimal protobuf wire-format reader over a byte range. */
internal class ObserveProtoReader(private val bytes: ByteArray, private var position: Int = 0, private val end: Int = bytes.size) {
  /**
   * Calls `field` on this reader for each (number, wire type) until the end or the first malformed
   * byte. The callback may read the value; a value it leaves unread is skipped.
   */
  fun forEachField(field: ObserveProtoReader.(number: Int, wireType: Int) -> Unit) {
    while (position < end) {
      val key = varint() ?: return
      val number = (key ushr 3).toInt()
      val wireType = (key and 7).toInt()
      if (number <= 0) return
      val before = position
      field(number, wireType)
      if (position == before && !skip(wireType)) return
    }
  }

  fun varint(): Long? {
    var result = 0L
    var shift = 0
    while (position < end && shift < 64) {
      val byte = bytes[position++].toInt()
      result = result or ((byte and 0x7f).toLong() shl shift)
      if (byte and 0x80 == 0) return result
      shift += 7
    }
    position = end
    return null
  }

  /** The bounds of a length-delimited value, consuming it; null when truncated. */
  fun delimited(): IntRange? {
    val length = varint() ?: return null
    if (length < 0 || length > end - position) {
      position = end
      return null
    }
    val start = position
    position += length.toInt()
    return start until position
  }

  fun string(): String? = delimited()?.let { String(bytes, it.first, it.last - it.first + 1, Charsets.UTF_8) }

  fun message(): ObserveProtoReader? = delimited()?.let { ObserveProtoReader(bytes, it.first, it.last + 1) }

  private fun skip(wireType: Int): Boolean = when (wireType) {
    0 -> varint() != null
    1 -> advance(8)
    2 -> delimited() != null
    5 -> advance(4)
    else -> false
  }

  private fun advance(count: Int): Boolean {
    if (end - position < count) {
      position = end
      return false
    }
    position += count
    return true
  }
}

internal data class ObserveTombstone(
  val signalName: String?,
  val signalNumber: Int?,
  val codeName: String?,
  val abortMessage: String?,
  val frames: List<ObserveFrame>,
)

internal object ObserveTraces {
  private const val WIRE_VARINT = 0
  private const val WIRE_DELIMITED = 2

  /**
   * Reads the fields of AOSP `system/core/debuggerd/proto/tombstone.proto` that a report needs:
   * Tombstone { tid = 6, signal_info = 10, abort_message = 14, threads = 16 (map<uint32, Thread>) },
   * Signal { number = 1, name = 2, code_name = 4 }, Thread { id = 1, current_backtrace = 4 },
   * BacktraceFrame { rel_pc = 1, function_name = 4, file_name = 6 }.
   * Frames come from the crashing thread (`tid`), or the first thread when it is missing.
   */
  fun tombstone(bytes: ByteArray, appPackage: String): ObserveTombstone {
    var tid: Long? = null
    var signalName: String? = null
    var signalNumber: Int? = null
    var codeName: String? = null
    var abortMessage: String? = null
    val threads = mutableListOf<Pair<Long?, List<ObserveFrame>>>()
    ObserveProtoReader(bytes).forEachField { number, wire ->
      when {
        number == 6 && wire == WIRE_VARINT -> tid = varint()
        number == 10 && wire == WIRE_DELIMITED -> message()?.forEachField { field, type ->
          when {
            field == 1 && type == WIRE_VARINT -> signalNumber = varint()?.toInt()
            field == 2 && type == WIRE_DELIMITED -> signalName = string()
            field == 4 && type == WIRE_DELIMITED -> codeName = string()
          }
        }
        number == 14 && wire == WIRE_DELIMITED -> abortMessage = string()
        number == 16 && wire == WIRE_DELIMITED -> message()?.let { threads += mapThread(it, appPackage) }
      }
    }
    val crashing = threads.firstOrNull { tid != null && it.first == tid } ?: threads.firstOrNull()
    return ObserveTombstone(
      ObserveCrashText.token(signalName, 20), signalNumber, ObserveCrashText.token(codeName, 60),
      abortMessage?.let(ObserveCrashText::scrub)?.ifEmpty { null }, crashing?.second ?: emptyList(),
    )
  }

  /** A `map<uint32, Thread>` entry: key = 1, value = 2. */
  private fun mapThread(entry: ObserveProtoReader, appPackage: String): Pair<Long?, List<ObserveFrame>> {
    var key: Long? = null
    var id: Long? = null
    val frames = mutableListOf<ObserveFrame>()
    entry.forEachField { number, wire ->
      if (number == 1 && wire == WIRE_VARINT) key = varint()
      if (number == 2 && wire == WIRE_DELIMITED) message()?.forEachField { field, type ->
        if (field == 1 && type == WIRE_VARINT) id = varint()
        if (field == 4 && type == WIRE_DELIMITED && frames.size < ObserveCrashReport.MAX_FRAMES) {
          message()?.let { frame(it, appPackage)?.let(frames::add) }
        }
      }
    }
    return (id ?: key) to frames
  }

  private fun frame(reader: ObserveProtoReader, appPackage: String): ObserveFrame? {
    var relPc: Long? = null
    var function: String? = null
    var file: String? = null
    reader.forEachField { number, wire ->
      when {
        number == 1 && wire == WIRE_VARINT -> relPc = varint()
        number == 4 && wire == WIRE_DELIMITED -> function = string()
        number == 6 && wire == WIRE_DELIMITED -> file = string()
      }
    }
    val path = file ?: return null
    return ObserveFrame(
      type = "native",
      image = ObserveCrashText.token(ObserveCrashText.baseName(path)),
      offset = relPc?.takeIf { it in 0..MAX_SAFE_INTEGER },
      symbol = ObserveCrashText.token(function, 300),
      inApp = path.contains("/$appPackage-") || path.contains("/$appPackage/"),
    )
  }

  private const val MAX_SAFE_INTEGER = 9_007_199_254_740_991L

  private val threadHeader = Regex("^\"(.*)\" .*")
  private val javaFrame = Regex("^\\s*at ([\\w$.<>-]+)\\.([\\w$<>-]+)\\((.*)\\)$")
  private val nativeFrame = Regex("^\\s*native: #\\d+ pc ([0-9a-fA-F]+)\\s+(\\S+)(?: \\((.+?)\\+\\d+\\))?")

  /** Frames of the `main` thread in an ANR dump: native frames and Java frames, innermost first. */
  fun anrFrames(text: String, appPackage: String): List<ObserveFrame> {
    val frames = mutableListOf<ObserveFrame>()
    var inMain = false
    for (line in text.lineSequence()) {
      val header = threadHeader.find(line)
      if (header != null) {
        if (inMain) break
        inMain = header.groupValues[1] == "main"
        continue
      }
      if (!inMain) continue
      if (line.isBlank()) break
      if (frames.size >= ObserveCrashReport.MAX_FRAMES) break
      val java = javaFrame.find(line)
      if (java != null) {
        val (className, method, location) = java.destructured
        val file = location.substringBefore(':').takeIf { it.contains('.') }
        frames += ObserveFrame(
          type = "jvm",
          file = file?.let { ObserveCrashText.token(it) },
          line = location.substringAfter(':', "").toLongOrNull(),
          symbol = ObserveCrashText.token("$className.$method", 300),
          inApp = className.startsWith("$appPackage."),
        )
        continue
      }
      nativeFrame.find(line)?.let { match ->
        val (pc, path, symbol) = match.destructured
        frames += ObserveFrame(
          type = "native",
          image = ObserveCrashText.token(ObserveCrashText.baseName(path)),
          offset = pc.toLongOrNull(16)?.takeIf { it in 0..MAX_SAFE_INTEGER },
          symbol = ObserveCrashText.token(symbol, 300),
          inApp = path.contains("/$appPackage-") || path.contains("/$appPackage/"),
        )
      }
    }
    return frames
  }
}
