package com.margelo.nitro.ota

import java.io.File
import java.net.URI
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ManifestTest {
  @Test fun allowsCleartextOnlyForTheConfiguredEmulatorProofOrigin() {
    val scope = OtaScope("example", "android", "preview", "", "", 100)
    val origin = URI("http://10.0.2.2:28765")
    val release = OtaConfiguration(scope, emptyMap(), origin)
    val proof = release.copy(testOnlyLoopback = true)
    assertFalse(release.allowsUrl(origin))
    assertTrue(release.allowsUrl(URI("https://example.test")))
    assertTrue(proof.allowsUrl(origin.resolve("/v1/blobs/bundle")))
    assertFalse(proof.copy(baseURL = URI("https://example.test:28765")).allowsUrl(origin))
    for (url in listOf("http://10.0.2.2:80", "http://10.0.2.2.example.test:28765", "http://user@10.0.2.2:28765")) {
      assertFalse(proof.allowsUrl(URI(url)))
    }
  }

  @Test fun resolvesAQueryOnlyAssetReferenceAgainstTheManifest() {
    val manifest = URI("https://example.test/preview/latest?install=one")
    assertEquals("https://example.test/preview/latest?blob=two", resolveAssetUrl(manifest, URI("?blob=two")).toString())
  }

  @Test fun verifiesSharedVectors() {
    val ownVectors = File(requireNotNull(System.getProperty("nitroOtaVectors")))
    val directory = System.getenv("NITRO_OTA_VECTOR_DIR")?.let(::File) ?: ownVectors
    val reference = parseObject(directory.resolve("valid.json").readText()).obj("manifest")
    val vectors = directory.listFiles()!!.filter { it.extension == "json" && it.name != "test-key.json" }
    assertTrue(vectors.size >= 7)
    for (file in vectors.sortedBy { it.name }) {
      val vector = parseObject(file.readText())
      val context = vector.obj("context")
      val scope = OtaScope(reference.text("appId"), reference.text("platform"), reference.text("channel"),
        context.text("runtimeFingerprint"), reference.text("frameworkId"), reference.integer("hbcVersion"))
      val keys = context.obj("publicKeys").entrySet().associate { it.key to it.value.asText() }
      val verdict = try {
        OtaManifest.verify(
          OtaEnvelope.parse(vector.obj("envelope")), scope, keys,
          context.integer("highestSequence"), timestamp(context.text("now")),
        )
        "valid"
      } catch (error: OtaException) {
        if (error.failure == Failure.SIGNATURE) "tampered" else error.failure.code
      }
      assertEquals(file.name, vector.text("verdict"), verdict)
    }
  }
}
