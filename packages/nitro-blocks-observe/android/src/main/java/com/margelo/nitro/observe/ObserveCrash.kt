package com.margelo.nitro.observe

import java.security.MessageDigest

// Crash reports for the contract's `crash` event (packages/nitro-blocks-cloud-contract/src/crashes.ts).
// Plain JVM only, so that test/kotlin.sh compiles it with kotlinc.

/** One stack frame, innermost first. Files and images are base names, never device paths. */
internal data class ObserveFrame(
  val type: String,
  val function: String? = null,
  val file: String? = null,
  val line: Long? = null,
  val column: Long? = null,
  val image: String? = null,
  val offset: Long? = null,
  val symbol: String? = null,
  val inApp: Boolean? = null,
) {
  val json: ObserveJson.Object
    get() {
      val fields = mutableListOf<Pair<String, Any>>("type" to type)
      function?.let { fields += "function" to it }
      file?.let { fields += "file" to it }
      line?.let { fields += "line" to it }
      column?.let { fields += "column" to it }
      image?.let { fields += "image" to it }
      offset?.let { fields += "offset" to it }
      symbol?.let { fields += "symbol" to it }
      inApp?.let { fields += "inApp" to it }
      return ObserveJson.Object(fields)
    }

  /** Identifies the frame for per-session deduplication of JavaScript errors. */
  val signature: String get() = "${function ?: symbol ?: ""}@${file ?: image ?: ""}:${line ?: 0}:${column ?: offset ?: 0}"
}

internal object ObserveCrashKind {
  const val NATIVE_CRASH = "native_crash"
  const val JS_FATAL = "js_fatal"
  const val JS_ERROR = "js_error"
  const val ANR = "anr"
  const val LOW_MEMORY = "low_memory"
}

internal data class ObserveCrashReport(
  val kind: String,
  val exceptionType: String? = null,
  val exceptionCode: String? = null,
  val signal: String? = null,
  val message: String? = null,
  val frames: List<ObserveFrame> = emptyList(),
  val bundle: ObserveBundle = ObserveBundle.UNKNOWN,
  val appVersion: String? = null,
  val buildNumber: String? = null,
  val osVersion: String? = null,
  val attributed: Boolean = true,
) {
  val fatal: Boolean get() = kind == ObserveCrashKind.NATIVE_CRASH || kind == ObserveCrashKind.JS_FATAL || kind == ObserveCrashKind.ANR

  val json: ObserveJson.Object
    get() {
      val fields = mutableListOf<Pair<String, Any>>("kind" to kind)
      exceptionType?.let { type ->
        val exception = mutableListOf<Pair<String, Any>>("type" to type)
        exceptionCode?.let { exception += "code" to it }
        signal?.let { exception += "signal" to it }
        fields += "exception" to ObserveJson.Object(exception)
      }
      message?.let { fields += "message" to it }
      fields += "frames" to frames.take(MAX_FRAMES).map { it.json }
      fields += "bundle" to bundle.json
      appVersion?.let { fields += "appVersion" to it }
      buildNumber?.let { fields += "buildNumber" to it }
      osVersion?.let { fields += "osVersion" to it }
      fields += "attributed" to attributed
      return ObserveJson.Object(fields)
    }

  companion object {
    const val MAX_FRAMES = 64
  }
}

internal object ObserveCrashText {
  const val MAX_MESSAGE = 300
  private const val MAX_TOKEN = 200
  private const val MAX_SYMBOL = 300
  private const val MAX_LINE = 100_000_000L
  private const val MAX_COLUMN = 1_000_000_000L

  // The same rules, in the same order, as the contract's `scrubCrashMessage`.
  private val messageRules = listOf(
    Regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}") to "[email]",
    Regex("(https?://[^\\s?#]+)\\?[^\\s#]*") to "\$1?[query]",
    Regex("\\b(Bearer|token|password|secret|apikey|api_key)(\\s*[:=]\\s*|\\s+)\\S+", RegexOption.IGNORE_CASE) to "\$1\$2[redacted]",
    Regex("\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\b") to "[id]",
    Regex("/(Users|home|var/mobile|data/user/\\d+)/[^\\s/]+") to "/\$1/~",
    Regex("\\d{5,}") to "[n]",
  )
  private val controls = Regex("[\\u0000\\r\\n\\t]+")
  private val exceptionName = Regex("[A-Za-z_$][A-Za-z0-9_$.]{0,159}")
  private val located = Regex("^at (?:(.+?) )?\\((?:address at )?(.+):(\\d+):(\\d+)\\)$")
  private val bare = Regex("^at ()(.+):(\\d+):(\\d+)$")
  private val native = Regex("^at (.+?) \\(native\\)$")
  private val namedLine = Regex("^([A-Za-z_$][A-Za-z0-9_$.]*): (.*)$")

  /** Scrubs e-mails, query strings, secrets, UUIDs, home directories and long digit runs; caps the length. */
  fun scrub(value: String): String {
    var result = value.replace(controls, " ")
    for ((pattern, replacement) in messageRules) result = pattern.replace(result, replacement)
    result = result.trim()
    return if (result.length > MAX_MESSAGE) result.take(MAX_MESSAGE - 1) + "…" else result
  }

  /** A JavaScript error name, or `Error` when the value is not a plain identifier. */
  fun exceptionType(name: String?): String = name?.takeIf { exceptionName.matches(it) } ?: "Error"

  fun baseName(path: String): String = path.substringAfterLast('/').substringAfterLast('\\')

  fun token(value: String?, max: Int = MAX_TOKEN): String? =
    value?.replace(controls, " ")?.trim()?.take(max)?.ifEmpty { null }

  /** Parses a Hermes `Error.stack` like the contract's `parseHermesStack`. */
  fun hermesStack(stack: String): List<ObserveFrame> {
    val frames = mutableListOf<ObserveFrame>()
    for (raw in stack.split('\n')) {
      if (frames.size >= ObserveCrashReport.MAX_FRAMES) break
      val line = raw.trim()
      val match = located.find(line) ?: bare.find(line)
      if (match != null) {
        val (function, path, lineText, columnText) = match.destructured
        frames += ObserveFrame(
          type = "js",
          function = token(function),
          file = token(baseName(path)),
          line = lineText.toLongOrNull()?.takeIf { it <= MAX_LINE },
          column = columnText.toLongOrNull()?.takeIf { it <= MAX_COLUMN },
        )
        continue
      }
      native.find(line)?.let { frames += ObserveFrame(type = "js", function = token(it.groupValues[1])) }
    }
    return frames
  }

  /** A JavaScript error reported by `recordJsError`. */
  fun jsError(fatal: Boolean, name: String, message: String, stack: String, bundle: ObserveBundle) = ObserveCrashReport(
    kind = if (fatal) ObserveCrashKind.JS_FATAL else ObserveCrashKind.JS_ERROR,
    exceptionType = exceptionType(name),
    message = scrub(message).ifEmpty { null },
    frames = hermesStack(stack),
    bundle = bundle,
  )

  /**
   * A launch failure description: `Name: message` on the first line (Java class prefixes such as
   * `com.example.JSException: TypeError: x` are unwrapped), then the Hermes stack.
   */
  fun launchError(description: String, bundle: ObserveBundle): ObserveCrashReport {
    // The JVM or C++ wrapper (`com.facebook.jni.CppException: …`) comes first; the JavaScript error
    // (`Error: …`) may follow on the same line or on a later one, before the stack frames.
    var chosen: Pair<String, String>? = null
    for (raw in description.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }) {
      if (raw.startsWith("at ")) break
      var line = raw
      var named: Pair<String, String>? = null
      while (true) {
        val match = namedLine.find(line) ?: break
        named = match.groupValues[1] to match.groupValues[2]
        if (!named.first.contains('.')) break
        line = named.second
      }
      if (chosen == null) chosen = named ?: ("Error" to raw)
      if (named != null && !named.first.contains('.')) {
        chosen = named
        break
      }
    }
    val (name, message) = chosen ?: ("Error" to "")
    return ObserveCrashReport(
      kind = ObserveCrashKind.JS_FATAL,
      exceptionType = exceptionType(name),
      message = scrub(message).ifEmpty { null },
      frames = hermesStack(description),
      bundle = bundle,
    )
  }

  /** An uncaught JVM exception. Frames of classes in `appPackage` are marked in-app. */
  fun throwable(error: Throwable, appPackage: String, bundle: ObserveBundle) = ObserveCrashReport(
    kind = ObserveCrashKind.NATIVE_CRASH,
    exceptionType = token(error.javaClass.name, 160),
    message = error.message?.let(::scrub)?.ifEmpty { null },
    frames = error.stackTrace.take(ObserveCrashReport.MAX_FRAMES).map { element ->
      ObserveFrame(
        type = "jvm",
        file = element.fileName?.let { token(baseName(it)) },
        line = element.lineNumber.toLong().takeIf { it >= 0 },
        symbol = token("${element.className}.${element.methodName}", MAX_SYMBOL),
        inApp = element.className.startsWith("$appPackage."),
      )
    },
    bundle = bundle,
  )

  /** UUIDv7 for an OS-delivered exit: the same exit always gets the same id, so redelivery dedupes. */
  fun exitEventId(pid: Int, timestamp: Long, reason: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest("$pid:$timestamp:$reason".toByteArray(Charsets.UTF_8))
    return ObserveFormat.uuidV7(timestamp, digest.copyOf(10))
  }
}
