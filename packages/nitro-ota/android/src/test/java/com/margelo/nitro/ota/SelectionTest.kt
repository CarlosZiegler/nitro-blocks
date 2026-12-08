package com.margelo.nitro.ota

import java.io.File
import java.nio.file.Files
import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class SelectionTest {
  @Test fun stagesConfirmsAndRollsBackOnColdLaunch() {
    val directory = File(requireNotNull(System.getProperty("nitroOtaVectors")))
    val fixture = parseObject(directory.resolve("test-key.json").readText())
    val keys = mapOf(fixture.text("keyId") to fixture.text("publicKeyBase64url"))
    val fixtures = parseObject(directory.resolve("../../test/launch-fixtures.json").readText())
    val context = fixtures.obj("context")
    val scope = OtaScope(context.text("appId"), context.text("platform"), context.text("channel"),
      context.text("runtimeFingerprint"), context.text("frameworkId"), context.integer("hbcVersion"))
    val scratch = Files.createTempDirectory("nitro-ota-junit").toFile()
    val root = scratch.resolve("install")
    val replacementRoot = scratch.resolve("replacement")
    try {
      fun boot(fingerprint: String = scope.runtimeFingerprint, storage: File = root): Pair<OtaService, OtaStore> {
        val configuration = OtaConfiguration(scope.copy(runtimeFingerprint = fingerprint), keys, null)
        val store = OtaStore(storage, configuration.scope)
        return OtaService(configuration, store) to store
      }

      fun publication(label: String) = OtaEnvelope.parse(fixtures.obj(label).obj("envelope"))

      fun stage(label: String, service: OtaService, store: OtaStore, change: (ByteArray) -> ByteArray = { it }) {
        val bundle = Base64.getDecoder().decode(fixtures.obj(label).text("bundle"))
        val temporary = store.makeTemporaryBundle()
        temporary.writeBytes(change(bundle))
        service.stage(publication(label), temporary)
      }

      val idB = fixtures.obj("b").text("updateId")
      val idC = fixtures.obj("c").text("updateId")
      val (a, aStore) = boot()
      assertNull(a.selectBundle())
      stage("b", a, aStore)
      assertNull(a.selectBundle())

      val (b, store) = boot()
      b.selectBundle()
      assertEquals(idB, b.status().launch)
      assertEquals(1, store.state.pending?.attempt)
      assertFalse(b.markReady(idC))
      assertFalse(b.markReady(idB))
      b.firstScreenPresented()
      assertNull(store.state.pending)
      assertEquals(idB, store.state.healthy.first())
      assertEquals(aStore.installId, store.installId)
      verifyReloads(::boot, ::stage, scope.runtimeFingerprint, idB, idC, root, scratch)

      val truncated = assertThrows(OtaException::class.java) {
        stage("c", b, store) { it.copyOf(it.size - 1) }
      }
      val wrongVersion = assertThrows(OtaException::class.java) {
        stage("c", b, store) { it.also { bytes -> bytes[8] = 99 } }
      }
      assertEquals(Failure.INVALID_BUNDLE, truncated.failure)
      assertEquals(Failure.INVALID_BUNDLE, wrongVersion.failure)
      assertEquals(10L, store.state.sequence)
      assertNull(store.state.staged)

      stage("c", b, store)
      for (attempt in 1..2) {
        val (cold, coldStore) = boot()
        cold.selectBundle()
        assertEquals(idC, cold.status().launch)
        assertEquals(attempt, coldStore.state.pending?.attempt)
      }
      val (fallback, fallbackStore) = boot()
      fallback.selectBundle()
      assertEquals(idB, fallback.status().launch)
      assertEquals(1, fallbackStore.state.quarantine.size)
      fallback.firstScreenPresented()
      assertTrue(fallback.markReady(idB))

      fallback.stage(publication("embedded"), null)
      val (rollback, _) = boot()
      assertNull(rollback.selectBundle())
      rollback.stage(publication("rollbackToB"), null)
      val (restore, _) = boot()
      val restoredFile = requireNotNull(restore.selectBundle())
      assertEquals(idB, restore.status().launch)
      check(root.copyRecursively(replacementRoot))
      restoredFile.writeText("corrupt")
      val (corrupt, corruptStore) = boot()
      assertNull(corrupt.selectBundle())
      assertEquals(2, corruptStore.state.quarantine.size)

      val (replacement, newStore) = boot("d".repeat(64), replacementRoot)
      assertNull(replacement.selectBundle())
      assertEquals(13L, newStore.state.sequence)
      assertEquals(store.installId, newStore.installId)
    } finally {
      scratch.deleteRecursively()
    }
  }

  /** B is healthy in [root]. Each case runs B, downloads C in the same process and applies it with a reload. */
  private fun verifyReloads(
    boot: (String, File) -> Pair<OtaService, OtaStore>,
    stage: (String, OtaService, OtaStore, (ByteArray) -> ByteArray) -> Unit,
    fingerprint: String, idB: String, idC: String, root: File, scratch: File,
  ) {
    for (outcome in listOf("fails", "hangs", "succeeds")) {
      val storage = scratch.resolve("reload-$outcome")
      check(root.copyRecursively(storage))
      val (running, store) = boot(fingerprint, storage)
      assertFalse("A reload needs this process's bundle selection", running.prepareReload())
      running.selectBundle()
      running.firstScreenPresented()
      assertTrue(running.markReady(idB))
      assertEquals(idB, running.status().launch)
      assertFalse("Nothing is staged", running.prepareReload())

      stage("c", running, store) { it }
      running.downloading = true
      assertFalse("A reload never starts while a download is writing", running.prepareReload())
      running.downloading = false
      val generation = running.generation
      assertFalse("Nothing to cancel before a reload is armed", running.cancelReload())
      assertTrue(running.prepareReload())
      assertEquals(generation + 1, running.generation)
      assertFalse("A reload is armed once", running.prepareReload())
      assertTrue("A reload the host could not perform can be rolled back", running.cancelReload())
      assertEquals(generation, running.generation)
      assertEquals(idB, running.status().launch)
      assertTrue("After cancellation B is still ready", running.markReady(idB))
      assertTrue("C can be armed again after cancellation", running.prepareReload())
      assertEquals(generation + 1, running.generation)
      running.firstScreenPresented()
      assertFalse("The outgoing runtime cannot confirm", running.markReady(idB))
      assertEquals(idB, store.state.healthy.first())

      assertTrue(running.selectBundle() != null)
      assertEquals(idC, running.status().launch)
      assertEquals(OtaState.Pending(idC, 1), store.state.pending)
      assertEquals(idB, store.state.healthy.first())
      assertFalse("C stays pending until presented", running.markReady(idC))

      when (outcome) {
        "fails" -> {
          running.launchFailed()
          assertEquals(1, store.state.quarantine.size)
          assertNull(store.state.pending)
          assertNull(store.state.staged)
          val (next, _) = boot(fingerprint, storage)
          next.selectBundle()
          assertEquals(idB, next.status().launch)
        }
        "hangs" -> for (expected in listOf(idC, idB)) {
          val (next, nextStore) = boot(fingerprint, storage)
          next.selectBundle()
          assertEquals(expected, next.status().launch)
          if (expected == idB) assertEquals(1, nextStore.state.quarantine.size)
        }
        else -> {
          running.firstScreenPresented()
          assertNull(store.state.pending)
          assertNull(store.state.staged)
          assertEquals(listOf(idC, idB), store.state.healthy)
        }
      }
    }
  }
}
