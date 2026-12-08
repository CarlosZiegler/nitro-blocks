package com.margelo.nitro.ota

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.lang.ref.WeakReference
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder
import java.time.Instant

internal data class OtaNotice(
  val type: String, val updateId: String? = null, val detail: String? = null, val progress: Double? = null,
  /** A stable failure code for native listeners; `detail` keeps the message for JavaScript. */
  val code: String? = null,
)

/** Classifies an operation error as a manifest failure code, `network` or `other`. */
internal fun otaFailureCode(error: Throwable): String = when (error) {
  is OtaException -> error.failure.code
  is IOException -> "network"
  else -> "other"
}

internal interface OtaObserver {
  fun receive(notice: OtaNotice)
}

internal class OtaService(private val configuration: OtaConfiguration, private val store: OtaStore) {
  private val lock = Any()
  private val eventLock = Any()
  private val observers = mutableListOf<WeakReference<OtaObserver>>()
  private var checkGeneration = 0L
  private var checked: Checked? = null
  // Internal so the launch tests can hold a download open.
  internal var downloading = false
  // An in-process reload is armed: downloads wait and the next selection runs as on a cold start.
  private var reloadArmed = false
  private var runtimeGeneration = 0
  private var resolved = false
  private var resolvedRollbackSignature: String? = null
  private var launch: Launch? = null
  private var presented = false
  private var readyRequested = false
  private var ready = false
  // The state replaced when a reload armed, kept so cancelReload can roll back a reload the host never performed.
  private var reloadSnapshot: ReloadSnapshot? = null

  private data class Launch(val manifest: OtaManifest, val file: File, val rollbackSignature: String?)

  private data class Checked(val envelope: OtaEnvelope, val manifest: OtaManifest, val url: URI)

  private data class ReloadSnapshot(
    val resolved: Boolean,
    val launch: Launch?,
    val resolvedRollbackSignature: String?,
    val presented: Boolean,
    val readyRequested: Boolean,
    val ready: Boolean,
  )

  fun observe(observer: OtaObserver) = synchronized(eventLock) {
    observers.removeAll { it.get() == null }
    observers.add(WeakReference(observer))
  }

  /** Increments when an in-process reload is armed. Listeners from an older JavaScript runtime stop receiving events. */
  val generation: Int get() = synchronized(eventLock) { runtimeGeneration }

  fun emit(notice: OtaNotice) {
    val live = synchronized(eventLock) {
      observers.removeAll { it.get() == null }
      observers.mapNotNull { it.get() }
    }
    for (observer in live) observer.receive(notice)
  }

  fun check(): OtaManifest? {
    val url = checkUrl ?: return null
    val generation = synchronized(lock) {
      checked = null
      ++checkGeneration
    }
    try {
      val content = ByteArrayOutputStream()
      val status = transfer(url, content, OtaManifest.ENVELOPE_LIMIT, envelope = true)
      val update = if (status == HttpURLConnection.HTTP_NO_CONTENT) null else {
        val envelope = OtaEnvelope.parse(decodeUtf8(content.toByteArray()))
        synchronized(lock) {
          if (generation != checkGeneration) return@synchronized null
          verifyAdmission(envelope).also { checked = Checked(envelope, it, url) }
        }
      }
      emit(OtaNotice("checked", update?.id))
      return update
    } catch (error: Exception) {
      if (error is OtaException && error.failure == Failure.REPLAY) {
        emit(OtaNotice("checked"))
        return null
      }
      emit(OtaNotice("rejected", detail = error.message, code = otaFailureCode(error)))
      throw error
    }
  }

  fun downloadAndStage(): OtaManifest? {
    val (envelope, manifest, url) = synchronized(lock) {
      if (downloading || reloadArmed) return null
      (checked ?: return null).also { downloading = true }
    }
    try {
      if (manifest.rollbackTarget == null) {
        val blobUrl = resolveAssetUrl(url, manifest.assetUrl)
        if (!configuration.allowsUrl(blobUrl)) reject(Failure.MALFORMED)
        val temporary = store.makeTemporaryBundle()
        try {
          temporary.outputStream().use { output ->
            transfer(blobUrl, output, manifest.size) { progress ->
              emit(OtaNotice("downloadProgress", manifest.id, progress = progress))
            }
            output.fd.sync()
          }
          stage(envelope, temporary)
        } finally {
          temporary.parentFile?.deleteRecursively()
        }
      } else {
        stage(envelope, null)
      }
      emit(OtaNotice("staged", manifest.id))
      return manifest
    } catch (error: Exception) {
      emit(OtaNotice("rejected", manifest.id, error.message, code = otaFailureCode(error)))
      throw error
    } finally {
      synchronized(lock) { downloading = false }
    }
  }

  fun stage(envelope: OtaEnvelope, temporaryBundle: File?) = synchronized(lock) {
    val manifest = verifyAdmission(envelope)
    val state = store.state
    val updated = if (manifest.rollbackTarget != null) {
      if (manifest.rollbackTarget != "embedded") verifiedBundle(manifest.rollbackTarget, state)
      state.copy(staged = null, healthy = emptyList(), rollback = envelope)
    } else {
      if (temporaryBundle == null) reject(Failure.INVALID_BUNDLE)
      val previous = state.updates[manifest.id]
      if (previous != null && previous.manifest != envelope.manifest) reject(Failure.MALFORMED)
      verifyBundle(temporaryBundle, manifest)
      store.promote(temporaryBundle, manifest)
      state.copy(updates = state.updates + (manifest.id to envelope), staged = manifest.id)
    }
    store.commit(updated.copy(sequence = manifest.sequence))
    if (checked?.manifest?.id == manifest.id) checked = null
  }

  private fun verifyAdmission(envelope: OtaEnvelope): OtaManifest {
    val manifest = OtaManifest.verify(
      envelope, configuration.scope, configuration.publicKeys, store.state.sequence, Instant.now(),
    )
    if (manifest.rollbackTarget == null && quarantineKey(manifest) in store.state.quarantine) {
      reject(Failure.QUARANTINED)
    }
    return manifest
  }

  private fun verifiedBundle(id: String, state: OtaState): Pair<OtaManifest, File> {
    val envelope = state.updates[id] ?: reject(Failure.ROLLBACK_TARGET)
    val manifest = OtaManifest.verify(envelope, configuration.scope, configuration.publicKeys)
    if (manifest.id != id || manifest.rollbackTarget != null) reject(Failure.MALFORMED)
    if (quarantineKey(manifest) in state.quarantine) reject(Failure.QUARANTINED)
    val file = store.blob(manifest.digest)
    verifyBundle(file, manifest)
    return manifest to file
  }

  private fun quarantineKey(manifest: OtaManifest): String = "${manifest.fingerprint}/${manifest.digest}"

  private val checkUrl: URI?
    get() {
      val base = configuration.baseURL ?: return null
      if (!configuration.allowsUrl(base) || base.rawQuery != null || base.rawFragment != null) return null
      val scope = configuration.scope
      val path = listOf("v1", scope.appId, scope.platform, scope.channel, "latest")
        .joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
      return URI.create("${base.toASCIIString().trimEnd('/')}/$path?fingerprint=${scope.runtimeFingerprint}&install=${store.installId}")
    }

  data class Status(
    val enabled: Boolean, val fingerprint: String, val launch: String?, val staged: String?,
    val healthy: String?, val pendingAttempt: Int?, val sequence: Long,
    val channel: String, val pendingUpdate: OtaManifest?, val installId: String,
  )

  /** The scope this service verifies against. */
  val scope: OtaScope get() = configuration.scope

  /** The update id and bundle digest launched by this process, once selection has run. */
  val launchedBundle: Pair<String, String>?
    get() = synchronized(lock) { launch?.let { it.manifest.id to it.manifest.digest } }

  fun status(): Status = synchronized(lock) {
    val state = store.state
    val envelope = state.staged?.takeUnless { it == launch?.manifest?.id }?.let(state.updates::get)
      ?: state.rollback?.takeUnless { it.sig == resolvedRollbackSignature }
    val pending = envelope?.let {
      runCatching { OtaManifest.verify(it, configuration.scope, configuration.publicKeys) }.getOrNull()
    }
    Status(checkUrl != null, configuration.scope.runtimeFingerprint, launch?.manifest?.id, state.staged,
      state.healthy.firstOrNull(), state.pending?.attempt, state.sequence, configuration.scope.channel, pending,
      store.installId)
  }

  /**
   * Arms an in-process reload of the JavaScript runtime. The next [selectBundle] runs exactly as on a
   * cold start: it counts an attempt and the selected update stays pending until [markReady] and native
   * presentation. Returns false when this process has not selected a bundle yet, a download is writing,
   * a reload is already armed, or no staged update or rollback differs from the running bundle.
   */
  fun prepareReload(): Boolean {
    val armed = synchronized(lock) {
      if (!resolved || downloading || reloadArmed) return@synchronized false
      val state = store.state
      val staged = state.staged != null && state.staged != launch?.manifest?.id
      val rollback = state.rollback != null && state.rollback.sig != resolvedRollbackSignature
      if (!staged && !rollback) return@synchronized false
      reloadSnapshot = ReloadSnapshot(resolved, launch, resolvedRollbackSignature, presented, readyRequested, ready)
      reloadArmed = true
      resolved = false
      launch = null
      resolvedRollbackSignature = null
      presented = false
      readyRequested = false
      ready = false
      true
    }
    if (armed) synchronized(eventLock) { runtimeGeneration++ }
    return armed
  }

  /**
   * Rolls back [prepareReload] when the host could not replace the runtime. The previously running
   * bundle keeps its launch and listeners, so apply and download can be tried again. Returns true
   * when a reload was armed and has now been cancelled.
   */
  fun cancelReload(): Boolean {
    val restored = synchronized(lock) {
      val snapshot = reloadSnapshot ?: return@synchronized false
      if (!reloadArmed) return@synchronized false
      reloadArmed = false
      resolved = snapshot.resolved
      launch = snapshot.launch
      resolvedRollbackSignature = snapshot.resolvedRollbackSignature
      presented = snapshot.presented
      readyRequested = snapshot.readyRequested
      ready = snapshot.ready
      reloadSnapshot = null
      true
    }
    if (restored) synchronized(eventLock) { runtimeGeneration-- }
    return restored
  }

  fun selectBundle(): File? {
    val notices = mutableListOf<OtaNotice>()
    try {
      return synchronized(lock) {
        if (resolved) return@synchronized launch?.file
        resolved = true
        reloadArmed = false
        reloadSnapshot = null
        var state = store.state
        val previous = state.pending
        state = state.copy(pending = null)
        if (previous != null && previous.attempt >= 2) {
          state = quarantine(previous.updateId, state)
          notices.add(OtaNotice("rolledBack", previous.updateId, "attempt-limit"))
        }
        val target = state.rollback?.let { directive ->
          runCatching { OtaManifest.verify(directive, configuration.scope, configuration.publicKeys).rollbackTarget }
            .getOrNull()
        }
        if (target == null) state = state.copy(rollback = null)
        resolvedRollbackSignature = state.rollback?.sig
        val candidates = (listOfNotNull(state.staged, target) + state.healthy).distinct()
        for (id in candidates) {
          if (id == "embedded") continue
          val (manifest, file) = try {
            verifiedBundle(id, state)
          } catch (error: Exception) {
            val failure = (error as? OtaException)?.failure ?: Failure.INVALID_BUNDLE
            state = if (failure == Failure.INVALID_BUNDLE) quarantine(id, state) else withoutCandidate(id, state)
            if (target == id) state = state.copy(rollback = null)
            notices.add(OtaNotice("rejected", id, failure.code))
            continue
          }
          val attempt = if (previous?.updateId == id) previous.attempt + 1 else 1
          state = state.copy(pending = OtaState.Pending(id, attempt))
          store.commit(state)
          launch = Launch(manifest, file, state.rollback?.sig)
          notices.add(OtaNotice("launchStarted", id, attempt.toString()))
          return@synchronized file
        }
        if (previous != null || candidates.isNotEmpty() || store.state.rollback != null) store.commit(state)
        null
      }
    } finally {
      notices.forEach(::emit)
    }
  }

  fun markReady(updateId: String): Boolean {
    val id = updateId.lowercase()
    val confirmed = synchronized(lock) {
      if (launch?.manifest?.id != id) return false
      readyRequested = true
      confirmWhenReady()
    }
    if (confirmed) emit(OtaNotice("ready", id))
    return synchronized(lock) { ready }
  }

  fun firstScreenPresented() {
    val id = synchronized(lock) {
      // The root that is on screen while a reload is armed belongs to the outgoing runtime.
      if (reloadArmed) return
      presented = true
      if (confirmWhenReady()) launch?.manifest?.id else null
    }
    if (id != null) emit(OtaNotice("ready", id))
  }

  private fun confirmWhenReady(): Boolean {
    val launch = launch ?: return false
    val id = launch.manifest.id
    if (ready || !presented || !readyRequested || store.state.pending?.updateId != id) return false
    var state = store.state.copy(pending = null)
    if (state.staged == id) state = state.copy(staged = null)
    if (state.rollback?.sig == launch.rollbackSignature) {
      val target = state.rollback?.let {
        OtaManifest.verify(it, configuration.scope, configuration.publicKeys).rollbackTarget
      }
      val fallback = if (target != null && target != "embedded") listOf(target) + state.healthy else state.healthy
      state = state.copy(healthy = (listOf(id) + fallback).distinct(), rollback = null)
    }
    store.commit(state)
    ready = true
    return true
  }

  fun launchFailed() {
    val id = synchronized(lock) {
      val id = launch?.manifest?.id ?: return
      if (store.state.pending?.updateId != id) return
      store.commit(quarantine(id, store.state).copy(pending = null))
      id
    }
    emit(OtaNotice("rolledBack", id, "launch-failed"))
  }

  private fun quarantine(id: String, state: OtaState): OtaState {
    val envelope = state.updates[id] ?: return state
    val manifest = runCatching { OtaManifest.verify(envelope, configuration.scope, configuration.publicKeys) }
      .getOrNull() ?: return state
    if (manifest.id != id || manifest.rollbackTarget != null) return state
    return withoutCandidate(id, state).copy(quarantine = state.quarantine + quarantineKey(manifest))
  }

  private fun withoutCandidate(id: String, state: OtaState): OtaState =
    state.copy(staged = state.staged?.takeUnless { it == id }, healthy = state.healthy.filterNot { it == id })
}
