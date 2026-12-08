package com.margelo.nitro.ota

import com.google.crypto.tink.subtle.Ed25519Verify
import com.google.gson.GsonBuilder
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.Strictness
import java.io.File
import java.io.IOException
import java.net.URI
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.time.Instant
import java.util.Base64

internal enum class Failure(val code: String) {
  MALFORMED("malformed"),
  REPLAY("replay"),
  EXPIRED("expired"),
  HTTP("http"),
  STORAGE("storage"),
  SIGNATURE("tampered-manifest"),
  UNKNOWN_KEY("wrong-key"),
  INCOMPATIBLE("wrong-fingerprint"),
  SCHEMA("unsupported-schema"),
  INVALID_BUNDLE("invalid-bundle"),
  ROLLBACK_TARGET("unavailable-rollback-target"),
  QUARANTINED("quarantined"),
}

internal class OtaException(val failure: Failure) : IOException("NitroOTA: ${failure.code}")

internal fun reject(failure: Failure): Nothing = throw OtaException(failure)

internal data class OtaScope(
  val appId: String,
  val platform: String,
  val channel: String,
  val runtimeFingerprint: String,
  val frameworkId: String,
  val hbcVersion: Long,
)

internal data class OtaConfiguration(
  val scope: OtaScope,
  val publicKeys: Map<String, String>,
  val baseURL: URI?,
  val testOnlyLoopback: Boolean = false,
) {
  fun allowsUrl(url: URI): Boolean = allowedHttps(url) ||
    (testOnlyLoopback && url.scheme == "http" && url.host == "10.0.2.2" &&
      baseURL?.scheme == "http" && baseURL.host == url.host && baseURL.port == url.port &&
      url.userInfo == null)

  companion object {
    fun parse(data: String, appId: String): OtaConfiguration {
      val resource = parseObject(data)
      val descriptor = resource.obj("descriptor")
      val scope = OtaScope(
        resource.text("appId"), descriptor.text("platform"), resource.text("channel"),
        resource.text("runtimeFingerprint"), descriptor.text("frameworkId"), descriptor.integer("hbcVersion"),
      )
      if (descriptor.integer("schema") != 1L || scope.platform != "android" || scope.appId != appId ||
        !hexDigest.matches(scope.runtimeFingerprint)
      ) reject(Failure.INCOMPATIBLE)
      val keys = resource.obj("publicKeys").entrySet().associate { it.key to it.value.asText() }
      val baseURL = resource.get("baseURL")?.asText()?.let(::URI)
      val testOnlyLoopback = resource.get("testOnlyLoopback")?.let {
        it.isJsonPrimitive && it.asJsonPrimitive.isBoolean && it.asBoolean
      } ?: false
      return OtaConfiguration(scope, keys, baseURL, testOnlyLoopback)
    }
  }
}

internal data class OtaEnvelope(val manifest: String, val keyId: String, val alg: String, val sig: String) {
  companion object {
    fun parse(data: String): OtaEnvelope = parse(parseObject(data))

    fun parse(parsed: JsonObject): OtaEnvelope =
      OtaEnvelope(parsed.text("manifest"), parsed.text("keyId"), parsed.text("alg"), parsed.text("sig"))
  }
}

internal data class OtaManifest(
  val id: String,
  val sequence: Long,
  val fingerprint: String,
  val hbcVersion: Long,
  val digest: String,
  val size: Int,
  val assetUrl: URI,
  val rollbackTarget: String?,
  val channel: String,
  val createdAt: String,
  val metadataJson: String?,
) {
  companion object {
    const val ENVELOPE_LIMIT = 256 * 1024
    const val BUNDLE_LIMIT = 32 * 1024 * 1024
    const val MAX_SEQUENCE = 9_007_199_254_740_991L

    fun verify(
      envelope: OtaEnvelope,
      scope: OtaScope,
      keys: Map<String, String>,
      lastSequence: Long? = null,
      now: Instant = Instant.now(),
    ): OtaManifest {
      if (envelope.alg != "ed25519") reject(Failure.MALFORMED)
      val bytes = decodeBase64Url(envelope.manifest) ?: reject(Failure.MALFORMED)
      val signature = decodeBase64Url(envelope.sig)?.takeIf { it.size == 64 } ?: reject(Failure.MALFORMED)
      val rawKey = keys[envelope.keyId]?.let(::decodeBase64Url)?.takeIf { it.size == 32 }
        ?: reject(Failure.UNKNOWN_KEY)
      try {
        Ed25519Verify(rawKey).verify(signature, bytes)
      } catch (_: GeneralSecurityException) {
        reject(Failure.SIGNATURE)
      }
      val parsed = parseObject(decodeUtf8(bytes))
      if (parsed.integer("schema") != 1L) reject(Failure.SCHEMA)
      if (parsed.get("assets")?.let { it.isJsonArray && it.asJsonArray.isEmpty } != true) reject(Failure.MALFORMED)
      val metadata = parsed.obj("metadata").toString()
      val id = parsed.text("updateId")
      val sequence = parsed.integer("sequence")
      val createdAt = parsed.text("createdAt")
      timestamp(createdAt)
      val expires = timestamp(parsed.text("expiresAt"))
      if (!uuidV7.matches(id) || sequence !in 1..MAX_SEQUENCE) reject(Failure.MALFORMED)
      val asset = parsed.obj("launchAsset")
      val digest = asset.text("sha256")
      val size = asset.integer("size")
      val url = assetReference(asset.text("url"))
      val rollback = parsed.get("rollback")?.let { parsed.obj("rollback").text("to") }
      if (asset.text("key") != "main" || asset.text("contentType") != "application/vnd.hermes.hbc" ||
        !hexDigest.matches(digest) || size !in 0L..BUNDLE_LIMIT.toLong() ||
        (rollback == null && size < 12) || (rollback != null && rollback != "embedded" && !uuidV7.matches(rollback))
      ) reject(Failure.MALFORMED)
      val fingerprint = parsed.text("runtimeFingerprint")
      val hbcVersion = parsed.integer("hbcVersion")
      if (hbcVersion !in 0..0xffffffffL) reject(Failure.MALFORMED)
      if (parsed.text("appId") != scope.appId || parsed.text("platform") != scope.platform ||
        parsed.text("channel") != scope.channel || fingerprint != scope.runtimeFingerprint ||
        parsed.text("frameworkId") != scope.frameworkId || hbcVersion != scope.hbcVersion
      ) reject(Failure.INCOMPATIBLE)
      if (lastSequence != null) {
        if (expires <= now) reject(Failure.EXPIRED)
        if (sequence <= lastSequence) reject(Failure.REPLAY)
      }
      return OtaManifest(
        id.lowercase(), sequence, fingerprint, hbcVersion, digest.lowercase(), size.toInt(), url,
        rollback?.lowercase(), scope.channel, createdAt, metadata.takeIf { it.toByteArray().size <= 16 * 1024 },
      )
    }
  }
}

internal val otaJson = GsonBuilder().setStrictness(Strictness.STRICT).create()
internal val hexDigest = Regex("[0-9a-f]{64}", RegexOption.IGNORE_CASE)
private val uuidV7 = Regex("[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", RegexOption.IGNORE_CASE)
private val utc = Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt](?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\\.[0-9]{1,9})?([Zz]|\\+00:00)")

internal fun parseObject(value: String): JsonObject {
  val element = try {
    otaJson.fromJson(value, JsonElement::class.java)
  } catch (_: RuntimeException) {
    reject(Failure.MALFORMED)
  }
  return element?.takeIf { it.isJsonObject }?.asJsonObject ?: reject(Failure.MALFORMED)
}

internal fun JsonElement.asText(): String =
  takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isString }?.asString ?: reject(Failure.MALFORMED)

internal fun JsonObject.text(name: String): String = get(name)?.asText() ?: reject(Failure.MALFORMED)

internal fun JsonObject.obj(name: String): JsonObject =
  get(name)?.takeIf { it.isJsonObject }?.asJsonObject ?: reject(Failure.MALFORMED)

internal fun JsonObject.integer(name: String): Long {
  val value = get(name)?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isNumber } ?: reject(Failure.MALFORMED)
  return try {
    value.asBigDecimal.longValueExact()
  } catch (_: IllegalArgumentException) {
    reject(Failure.MALFORMED)
  } catch (_: ArithmeticException) {
    reject(Failure.MALFORMED)
  }
}

internal fun timestamp(value: String): Instant {
  if (!utc.matches(value)) reject(Failure.MALFORMED)
  return try {
    Instant.parse(if (value.endsWith("+00:00")) value.removeSuffix("+00:00") + "Z" else value.uppercase())
  } catch (_: RuntimeException) {
    reject(Failure.MALFORMED)
  }
}

internal fun decodeUtf8(bytes: ByteArray): String = try {
  Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
} catch (_: IOException) {
  reject(Failure.MALFORMED)
}

private fun decodeBase64Url(value: String): ByteArray? = try {
  Base64.getUrlDecoder().decode(value).takeIf { Base64.getUrlEncoder().withoutPadding().encodeToString(it) == value }
} catch (_: IllegalArgumentException) {
  null
}

private fun assetReference(value: String): URI {
  if (value.isEmpty()) reject(Failure.MALFORMED)
  val reference = try {
    URI(value)
  } catch (_: Exception) {
    reject(Failure.MALFORMED)
  }
  if (reference.userInfo != null || (reference.isAbsolute && !allowedHttps(reference))) reject(Failure.MALFORMED)
  return reference
}

internal fun resolveAssetUrl(manifest: URI, reference: URI): URI {
  // java.net.URI drops the final path segment for a query-only reference.
  if (!reference.isAbsolute && reference.rawAuthority == null &&
    reference.rawPath.isEmpty() && reference.rawQuery != null
  ) {
    return URI(manifest.toASCIIString().substringBefore('?') + reference.toASCIIString())
  }
  return manifest.resolve(reference)
}

internal fun allowedHttps(url: URI): Boolean =
  url.scheme.equals("https", ignoreCase = true) && !url.host.isNullOrEmpty() && url.userInfo == null

internal fun ByteArray.hex(): String = joinToString("") { "%02x".format(it) }

internal fun verifyBundle(file: File, manifest: OtaManifest) {
  file.inputStream().buffered().use { input ->
    val header = ByteArray(12)
    var count = 0
    while (count < header.size) {
      val read = input.read(header, count, header.size - count)
      if (read < 0) reject(Failure.INVALID_BUNDLE)
      count += read
    }
    val raw = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN)
    if (raw.long != 0x1f1903c103bc1fc6L || (raw.int.toLong() and 0xffffffffL) != manifest.hbcVersion) {
      reject(Failure.INVALID_BUNDLE)
    }
    val hash = MessageDigest.getInstance("SHA-256")
    hash.update(header)
    val chunk = ByteArray(64 * 1024)
    while (true) {
      val read = input.read(chunk)
      if (read < 0) break
      count += read
      if (count > manifest.size) reject(Failure.INVALID_BUNDLE)
      hash.update(chunk, 0, read)
    }
    if (count != manifest.size || hash.digest().hex() != manifest.digest) reject(Failure.INVALID_BUNDLE)
  }
}
