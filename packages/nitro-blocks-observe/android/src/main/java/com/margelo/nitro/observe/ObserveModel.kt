package com.margelo.nitro.observe

import java.net.URI
import java.security.SecureRandom

// Event model, wire encoding and validation for the Nitro Cloud event contract
// (packages/nitro-blocks-cloud-contract/src/events.ts). Plain JVM only: no android.* imports, so that
// test/kotlin.sh can compile this file with kotlinc.

internal enum class ObserveEventType(val wire: String, val priority: Int) {
  SESSION_STARTED("session_started", 2),
  OTA_OFFERED("ota_offered", 1),
  OTA_STAGED("ota_staged", 1),
  OTA_EXECUTED("ota_executed", 2),
  OTA_READY("ota_ready", 2),
  OTA_REJECTED("ota_rejected", 3),
  OTA_ROLLED_BACK("ota_rolled_back", 3),
  LAUNCH_FALLBACK("launch_fallback", 3),
  LAUNCH_FAILED("launch_failed", 3),
  CRASH("crash", 4);

  companion object {
    fun fromWire(value: String): ObserveEventType? = entries.firstOrNull { it.wire == value }
  }
}

internal object ObserveDetail {
  /** The contract's `eventDetail` enum. Anything else is sent as `other`. */
  val values = setOf(
    "malformed", "replay", "expired", "http", "storage", "tampered-manifest", "wrong-key",
    "wrong-fingerprint", "unsupported-schema", "invalid-bundle", "unavailable-rollback-target",
    "quarantined", "attempt-limit", "launch-failed", "network", "other",
  )

  /** Maps a nitro-ota notice detail to the enum. Free text never leaves the device. */
  fun map(raw: String?): String? {
    if (raw == null) return null
    val value = raw.trim().removePrefix("NitroOTA: ")
    return if (value in values) value else "other"
  }
}

internal data class ObserveBundle(val source: String, val updateId: String?, val sha256: String?) {
  val json: ObserveJson.Object
    get() {
      val fields = mutableListOf<Pair<String, Any>>("source" to source)
      updateId?.let { fields += "updateId" to it }
      sha256?.let { fields += "sha256" to it }
      return ObserveJson.Object(fields)
    }

  companion object {
    /** The host has not selected a bundle yet. */
    val UNKNOWN = ObserveBundle("unknown", null, null)

    fun of(updateId: String?, sha256: String?) = ObserveBundle(
      if (updateId == null) "embedded" else "ota", ObserveFormat.updateId(updateId), ObserveFormat.sha256(sha256),
    )
  }
}

internal data class ObserveEvent(
  val eventId: String,
  val sessionId: String,
  val type: ObserveEventType,
  /** Unix time in milliseconds. */
  val at: Long,
  val updateId: String? = null,
  val attempt: Int? = null,
  val detail: String? = null,
  val bundle: ObserveBundle? = null,
  val crash: ObserveCrashReport? = null,
) {
  /** Compact JSON with the contract's keys in a fixed order. */
  val json: String
    get() {
      val fields = mutableListOf<Pair<String, Any>>(
        "eventId" to eventId, "sessionId" to sessionId, "type" to type.wire, "at" to ObserveFormat.timestamp(at),
      )
      updateId?.let { fields += "updateId" to it }
      attempt?.let { fields += "attempt" to it.toLong() }
      detail?.let { fields += "detail" to it }
      bundle?.let { fields += "bundle" to it.json }
      crash?.let { fields += "crash" to it.json }
      return ObserveJson.encode(ObserveJson.Object(fields))
    }
}

/** The parts of a nitro-ota notice that become an event. */
internal data class ObserveNoticeEvent(
  val type: ObserveEventType, val updateId: String? = null, val attempt: Int? = null, val detail: String? = null,
)

internal object ObserveMapping {
  /** Maps a native nitro-ota notice (type, update id, detail) to an event, or null to ignore it. */
  fun notice(type: String, updateId: String?, detail: String?): ObserveNoticeEvent? {
    val id = ObserveFormat.updateId(updateId)
    return when (type) {
      "checked" -> id?.let { ObserveNoticeEvent(ObserveEventType.OTA_OFFERED, it) }
      "staged" -> ObserveNoticeEvent(ObserveEventType.OTA_STAGED, id)
      "launchStarted" -> ObserveNoticeEvent(
        ObserveEventType.OTA_EXECUTED, id, detail?.trim()?.toIntOrNull()?.coerceIn(1, 100),
      )
      "ready" -> ObserveNoticeEvent(ObserveEventType.OTA_READY, id)
      "rejected" -> ObserveNoticeEvent(ObserveEventType.OTA_REJECTED, id, detail = ObserveDetail.map(detail))
      "rolledBack" -> ObserveNoticeEvent(ObserveEventType.OTA_ROLLED_BACK, id, detail = ObserveDetail.map(detail))
      else -> null
    }
  }
}

/** A tiny JSON encoder with ordered keys: strings, numbers, booleans, objects, lists and pre-encoded arrays. */
internal object ObserveJson {
  class Object(val fields: List<Pair<String, Any>>)
  class RawArray(val values: List<String>)

  fun encode(value: Any): String = when (value) {
    is String -> quote(value)
    is Long -> value.toString()
    is Int -> value.toString()
    is Boolean -> value.toString()
    is List<*> -> value.joinToString(",", "[", "]") { encode(it ?: throw IllegalArgumentException("null in JSON list")) }
    is Object -> value.fields.joinToString(",", "{", "}") { quote(it.first) + ":" + encode(it.second) }
    is RawArray -> value.values.joinToString(",", "[", "]")
    else -> throw IllegalArgumentException("Unsupported JSON value")
  }

  fun quote(value: String): String {
    val result = StringBuilder("\"")
    for (char in value) {
      when {
        char == '"' -> result.append("\\\"")
        char == '\\' -> result.append("\\\\")
        char == '\n' -> result.append("\\n")
        char == '\r' -> result.append("\\r")
        char == '\t' -> result.append("\\t")
        char.code < 0x20 || char == ' ' || char == ' ' -> result.append(String.format("\\u%04x", char.code))
        else -> result.append(char)
      }
    }
    return result.append('"').toString()
  }
}

internal object ObserveFormat {
  private val uuidV7 = Regex("[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
  private val uuid = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
  private val hex64 = Regex("[0-9a-f]{64}")
  private val channelPattern = Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,63}")
  private val appIdPattern = Regex("[A-Za-z0-9][A-Za-z0-9._-]{0,199}")
  private val modelCharacters = Regex("[^A-Za-z0-9 ,._()+-]")
  private val random = SecureRandom()

  fun isUUIDv7(value: String) = uuidV7.matches(value)
  fun isUUID(value: String) = uuid.matches(value)
  fun updateId(value: String?): String? = value?.lowercase()?.takeIf(::isUUIDv7)
  fun sha256(value: String?): String? = value?.lowercase()?.takeIf { hex64.matches(it) }
  fun channel(value: String?): String? = value?.takeIf { channelPattern.matches(it) }
  fun appId(value: String?): String? = value?.takeIf { appIdPattern.matches(it) }

  /** Version and build strings keep only the contract's characters, at most 40 of them. */
  fun versionToken(value: String?): String {
    val token = (value ?: "").filter { it.isLetterOrDigit() && it.code < 128 || it in ".+-" }.take(40)
    return token.ifEmpty { "0" }
  }

  /** The contract's hardware model identifier (`Pixel 7a`), or null when nothing usable is left. */
  fun deviceModel(value: String?): String? {
    val cleaned = (value ?: "").replace(modelCharacters, "").trimStart { !it.isLetterOrDigit() }
    return cleaned.take(64).trimEnd().ifEmpty { null }
  }

  /** `major.minor` from an OS release string such as `15`, `14.1` or `8.1.0`. */
  fun osVersion(release: String?): String {
    val parts = Regex("^(\\d{1,3})(?:\\.(\\d{1,3}))?").find(release?.trim() ?: "")?.groupValues
      ?: return "0"
    return if (parts[2].isEmpty()) parts[1] else "${parts[1]}.${parts[2]}"
  }

  /** RFC 3339 UTC timestamp with milliseconds, for example `2026-12-03T10:15:30.123Z`. */
  fun timestamp(milliseconds: Long): String {
    val ms = milliseconds.coerceAtLeast(0)
    val seconds = ms / 1000
    val days = seconds / 86_400
    val secondOfDay = seconds % 86_400
    // Howard Hinnant's civil_from_days.
    val z = days + 719_468
    val era = z / 146_097
    val doe = z - era * 146_097
    val yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val day = doy - (153 * mp + 2) / 5 + 1
    val month = if (mp < 10) mp + 3 else mp - 9
    val year = yoe + era * 400 + if (month <= 2) 1 else 0
    return String.format(
      java.util.Locale.ROOT, "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ", year, month, day,
      secondOfDay / 3600, secondOfDay % 3600 / 60, secondOfDay % 60, ms % 1000,
    )
  }

  /** UUIDv7 (RFC 9562), lowercase, from a millisecond timestamp and ten random bytes. */
  fun uuidV7(now: Long, random: ByteArray = randomBytes(10)): String {
    require(random.size >= 10)
    val bytes = ByteArray(16)
    var time = now.coerceAtLeast(0)
    for (index in 5 downTo 0) {
      bytes[index] = (time and 0xff).toByte()
      time = time shr 8
    }
    bytes[6] = ((random[0].toInt() and 0x0f) or 0x70).toByte()
    bytes[7] = random[1]
    bytes[8] = ((random[2].toInt() and 0x3f) or 0x80).toByte()
    bytes[9] = random[3]
    for (index in 0 until 6) bytes[10 + index] = random[4 + index]
    val hex = bytes.joinToString("") { String.format("%02x", it.toInt() and 0xff) }
    return "${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}"
  }

  fun randomBytes(count: Int): ByteArray = ByteArray(count).also { random.nextBytes(it) }
}

/** The validated `nitro-observe.json` resource. */
internal data class ObserveConfiguration(val ingestUrl: URI, val ingestKey: String, val requireConsent: Boolean) {
  companion object {
    private val keyPattern = Regex("nik_[0-9a-z]{10,40}")

    /**
     * Returns null for a bad key or an endpoint the module may not call. `loopbackHost` is the
     * only plain-HTTP host allowed, and only with `testOnlyLoopback`.
     */
    fun make(
      endpoint: String, ingestKey: String, requireConsent: Boolean, testOnlyLoopback: Boolean, loopbackHost: String?,
    ): ObserveConfiguration? {
      if (!keyPattern.matches(ingestKey)) return null
      val uri = try {
        URI(endpoint)
      } catch (_: Exception) {
        return null
      }
      val host = uri.host
      if (host.isNullOrEmpty() || uri.rawUserInfo != null || uri.rawQuery != null || uri.rawFragment != null) {
        return null
      }
      val scheme = uri.scheme?.lowercase()
      val allowed = scheme == "https" ||
        (scheme == "http" && testOnlyLoopback && loopbackHost != null && host == loopbackHost)
      if (!allowed) return null
      val base = (uri.rawPath ?: "").trimEnd('/')
      val ingest = try {
        URI("${uri.scheme}://${uri.rawAuthority}$base/v1/ingest/events")
      } catch (_: Exception) {
        return null
      }
      return ObserveConfiguration(ingest, ingestKey, requireConsent)
    }
  }
}

/** App and device context sent with every batch. No personal data. */
internal data class ObserveAppInfo(
  val appId: String,
  val platform: String,
  val version: String,
  val buildNumber: String,
  val runtimeFingerprint: String?,
  val channel: String?,
  val osVersion: String,
  /** Hardware model identifier such as `Pixel 7a`; never a device name. */
  val model: String? = null,
) {
  companion object {
    fun make(
      appId: String?, platform: String, version: String?, buildNumber: String?,
      runtimeFingerprint: String?, channel: String?, osVersion: String, model: String? = null,
    ): ObserveAppInfo? {
      val validAppId = ObserveFormat.appId(appId) ?: return null
      if (platform != "ios" && platform != "android") return null
      return ObserveAppInfo(
        validAppId, platform, ObserveFormat.versionToken(version), ObserveFormat.versionToken(buildNumber),
        ObserveFormat.sha256(runtimeFingerprint), ObserveFormat.channel(channel), osVersion,
        ObserveFormat.deviceModel(model),
      )
    }
  }
}

internal object ObserveEnvelope {
  const val SDK_NAME = "nitro-observe"
  const val SDK_VERSION = "0.2.0"
  const val SCHEMA = 2L

  /** The contract's `ingestEnvelope`, with already-encoded events. */
  fun json(app: ObserveAppInfo, installId: String, sentAt: Long, events: List<String>): String {
    val appFields = mutableListOf<Pair<String, Any>>(
      "appId" to app.appId, "platform" to app.platform, "version" to app.version, "buildNumber" to app.buildNumber,
    )
    app.runtimeFingerprint?.let { appFields += "runtimeFingerprint" to it }
    app.channel?.let { appFields += "channel" to it }
    val deviceFields = mutableListOf<Pair<String, Any>>("osVersion" to app.osVersion)
    app.model?.let { deviceFields += "model" to it }
    return ObserveJson.encode(
      ObserveJson.Object(
        listOf(
          "schema" to SCHEMA,
          "sdk" to ObserveJson.Object(listOf("name" to SDK_NAME, "version" to SDK_VERSION)),
          "app" to ObserveJson.Object(appFields),
          "device" to ObserveJson.Object(deviceFields),
          "installId" to installId,
          "sentAt" to ObserveFormat.timestamp(sentAt),
          "events" to ObserveJson.RawArray(events),
        ),
      ),
    )
  }
}
