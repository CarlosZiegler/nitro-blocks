package com.margelo.nitro.ota

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import java.io.File
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.READ
import java.security.MessageDigest
import java.util.UUID

internal data class OtaState(
  val sequence: Long = 0,
  val updates: Map<String, OtaEnvelope> = emptyMap(),
  val staged: String? = null,
  val healthy: List<String> = emptyList(),
  val pending: Pending? = null,
  val quarantine: Set<String> = emptySet(),
  val rollback: OtaEnvelope? = null,
) {
  data class Pending(val updateId: String, val attempt: Int)

  fun toJson(): JsonObject = JsonObject().apply {
    addProperty("sequence", sequence)
    add("updates", JsonObject().apply {
      for ((id, envelope) in updates) add(id, envelope.toJson())
    })
    staged?.let { addProperty("staged", it) }
    add("healthy", JsonArray().apply { healthy.forEach { add(it) } })
    pending?.let {
      add("pending", JsonObject().apply {
        addProperty("updateId", it.updateId)
        addProperty("attempt", it.attempt)
      })
    }
    add("quarantine", JsonArray().apply { quarantine.forEach { add(it) } })
    rollback?.let { add("rollback", it.toJson()) }
  }

  companion object {
    fun parse(data: String): OtaState {
      val objectValue = parseObject(data)
      fun strings(name: String): List<String> = objectValue.get(name)
        ?.takeIf { it.isJsonArray }?.asJsonArray?.map { it.asText() } ?: reject(Failure.STORAGE)
      val updates = objectValue.obj("updates").entrySet().associate {
        if (!it.value.isJsonObject) reject(Failure.STORAGE)
        it.key to OtaEnvelope.parse(it.value.asJsonObject)
      }
      val pending = objectValue.get("pending")?.let {
        val fields = objectValue.obj("pending")
        val attempt = fields.integer("attempt")
        if (attempt !in 1..2) reject(Failure.STORAGE)
        Pending(fields.text("updateId"), attempt.toInt())
      }
      val sequence = objectValue.integer("sequence")
      if (sequence !in 0..OtaManifest.MAX_SEQUENCE) reject(Failure.STORAGE)
      return OtaState(
        sequence, updates, objectValue.get("staged")?.asText(), strings("healthy"), pending,
        strings("quarantine").toSet(), objectValue.get("rollback")?.let { OtaEnvelope.parse(objectValue.obj("rollback")) },
      )
    }
  }
}

private fun OtaEnvelope.toJson(): JsonObject = JsonObject().apply {
  addProperty("manifest", manifest)
  addProperty("keyId", keyId)
  addProperty("alg", alg)
  addProperty("sig", sig)
}

internal class OtaStore(root: File, scope: OtaScope) {
  val installId: String
  private val directory: File
  private val temporary: File
  private val blobs: File
  private val stateFile: File
  var state: OtaState
    private set

  init {
    root.ensureDirectory()
    val installFile = root.resolve("install-id")
    installId = if (installFile.exists()) {
      installFile.readText().also { UUID.fromString(it) }
    } else {
      UUID.randomUUID().toString().also { writeAtomically(installFile, it) }
    }

    val scopeBytes = otaJson.toJson(listOf(scope.appId, scope.platform, scope.channel)).toByteArray()
    directory = root.resolve(MessageDigest.getInstance("SHA-256").digest(scopeBytes).hex())
    temporary = directory.resolve("tmp")
    blobs = directory.resolve("blobs")
    stateFile = directory.resolve("state.json")
    blobs.ensureDirectory()
    if (!temporary.deleteRecursively()) reject(Failure.STORAGE)
    temporary.ensureDirectory()
    state = if (stateFile.exists()) OtaState.parse(stateFile.readText()) else OtaState()
  }

  fun commit(updated: OtaState) {
    writeAtomically(stateFile, updated.toJson().toString())
    state = updated
  }

  fun makeTemporaryBundle(): File {
    val directory = temporary.resolve(UUID.randomUUID().toString())
    if (!directory.mkdir()) reject(Failure.STORAGE)
    return directory.resolve("main.hbc")
  }

  fun blob(digest: String): File = blobs.resolve("$digest.hbc")

  fun promote(temporaryBundle: File, manifest: OtaManifest) {
    val destination = blob(manifest.digest)
    if (runCatching { verifyBundle(destination, manifest) }.isSuccess) return
    moveAtomically(temporaryBundle, destination)
  }
}

private fun File.ensureDirectory() {
  if (!mkdirs() && !isDirectory) reject(Failure.STORAGE)
}

private fun writeAtomically(destination: File, value: String) {
  val temporary = File.createTempFile("nitro-ota-", ".tmp", destination.parentFile)
  try {
    temporary.outputStream().use {
      it.write(value.toByteArray())
      it.fd.sync()
    }
    moveAtomically(temporary, destination)
  } finally {
    temporary.delete()
  }
}

private fun moveAtomically(source: File, destination: File) {
  Files.move(source.toPath(), destination.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
  // Directory sync is best effort on filesystems that do not support it.
  runCatching { FileChannel.open(destination.parentFile!!.toPath(), READ).use { it.force(true) } }
}
