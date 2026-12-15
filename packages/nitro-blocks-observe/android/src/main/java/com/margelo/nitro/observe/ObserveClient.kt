package com.margelo.nitro.observe

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ThreadFactory
import java.util.concurrent.TimeUnit

internal enum class ObserveConsent(val wire: String) {
  GRANTED("granted"),
  DENIED("denied"),
  UNSET("unset");

  companion object {
    fun fromWire(value: String?): ObserveConsent = entries.firstOrNull { it.wire == value } ?: UNSET
  }
}

/**
 * Records launch and OTA health events and crashes into a durable queue and uploads them in batches.
 *
 * Thread-safe. Recording only touches memory and schedules work: file writes run on a single I/O
 * thread and uploads on a separate upload thread, so a slow network never delays a write.
 */
internal class ObserveClient(
  val configuration: ObserveConfiguration,
  val app: ObserveAppInfo,
  private val directory: File,
  private val clock: () -> Long = System::currentTimeMillis,
  private val random: () -> Double = Math::random,
  private val scheduling: Boolean = true,
  private val log: (String, Throwable?) -> Unit = { _, _ -> },
  /** This process's id, kept in the session ring so a later process can match OS exit reports. */
  private val processId: Int = 0,
  private val transport: ObserveTransport,
) {
  private val lock = Any()
  private val fileLock = Any()
  private val ioExecutor = Executors.newSingleThreadExecutor(daemon("nitro-observe-io"))
  private val uploadExecutor: ScheduledExecutorService =
    Executors.newSingleThreadScheduledExecutor(daemon("nitro-observe-upload"))

  // Guarded by `lock`.
  /** The current session: one per JavaScript runtime, so an in-process reload starts a new one. */
  private var startedAt: Long = clock()
  private var currentSession: String = ObserveFormat.uuidV7(startedAt)
  private var queue: ObserveQueue
  private var consentValue: ObserveConsent
  private var generation = 0L
  private var persistScheduled = false
  private var selected = false
  private var sessionBundle: ObserveBundle? = null
  private var sessionRecorded = false
  private val selectionFailures = mutableListOf<ObserveNoticeEvent>()
  private var failures = 0
  private var batchLimit = ObserveUploadPolicy.MAX_BATCH_EVENTS
  private var nextAllowedAt = 0L
  private var scheduledAt: Long? = null
  private var scheduleToken = 0L
  private var uploadEpoch = 0L
  private var activeUpload: ObserveUpload? = null
  private var ring = mutableListOf<ObserveSessionRecord>()
  private var sessionFatal = false
  private val jsErrors = mutableSetOf<String>()

  // Guarded by `fileLock`.
  private var writtenGeneration = 0L
  private var installId: String? = null

  init {
    // Reading never creates the directory: a disabled or unconsented install writes nothing.
    val consent = ObserveConsent.fromWire(runCatching { file("consent").readText().trim() }.getOrNull())
    consentValue = consent
    val collecting = if (configuration.requireConsent) consent == ObserveConsent.GRANTED else consent != ObserveConsent.DENIED
    // Events queued before consent was required or withdrawn are never loaded.
    val data = if (collecting) runCatching { file("queue").readBytes() }.getOrNull() else null
    queue = data?.let { ObserveQueue.load(it, clock()) } ?: ObserveQueue()
    if (collecting) {
      runCatching { file(SESSIONS).readBytes() }.getOrNull()?.let { ring = ObserveSessions.load(it).toMutableList() }
    }
    // A previous process may have stopped after saving denial and before removing the files.
    if (consent == ObserveConsent.DENIED) synchronized(fileLock) { purgeLocalData() }
  }

  // Recording

  val consent: ObserveConsent get() = synchronized(lock) { consentValue }

  /** The session of the running JavaScript runtime. */
  val sessionId: String get() = synchronized(lock) { currentSession }

  val isCollecting: Boolean get() = synchronized(lock) { collecting }

  private val collecting: Boolean
    get() = if (configuration.requireConsent) consentValue == ObserveConsent.GRANTED
    else consentValue != ObserveConsent.DENIED

  fun recordOtaNotice(type: String, updateId: String?, detail: String?) {
    val mapped = ObserveMapping.notice(type, updateId, detail) ?: return
    val recorded = synchronized(lock) {
      if (collecting && !selected && (mapped.type == ObserveEventType.OTA_REJECTED || mapped.type == ObserveEventType.OTA_ROLLED_BACK)) {
        selectionFailures.add(mapped)
      }
      append(mapped.type, mapped.updateId, mapped.attempt, mapped.detail)
    }
    if (recorded) didRecord(DEBOUNCE)
  }

  /**
   * Records the bundle the JavaScript runtime runs. The first call of a process also records a fallback
   * for each candidate that failed selection. A later call is an in-process reload (NitroOTA's
   * "Restart now" through `NitroActivity.reload()`): it starts a new session for the new runtime, so
   * its sessions, crashes and source map belong to the bundle it loaded.
   */
  fun bundleSelected(updateId: String?, sha256: String?) {
    val recorded = synchronized(lock) {
      val reload = selected
      if (reload) startSession()
      selected = true
      val bundle = ObserveBundle.of(updateId, sha256)
      sessionBundle = bundle
      if (!collecting) return
      sessionRecorded = append(ObserveEventType.SESSION_STARTED, bundle = bundle)
      if (!reload) {
        for (failure in selectionFailures) {
          append(ObserveEventType.LAUNCH_FALLBACK, failure.updateId, detail = failure.detail ?: "other")
        }
      }
      if (sessionRecorded) addCurrentSession(bundle)
      sessionRecorded
    }
    if (recorded) sessionDidStart()
  }

  /** Must hold `lock`. A new session in this process, with its own fatal error and error budget. */
  private fun startSession() {
    startedAt = clock()
    currentSession = ObserveFormat.uuidV7(startedAt)
    sessionRecorded = false
    sessionFatal = false
    jsErrors.clear()
    generation += 1
  }

  /**
   * Records a fatal launch failure and writes the queue before returning; the process may die next.
   * With the error's description, also records a `js_fatal` crash parsed from it.
   */
  fun launchFailed(error: String? = null) {
    val recorded = synchronized(lock) {
      val failed = append(ObserveEventType.LAUNCH_FAILED, sessionBundle?.updateId)
      if (failed && error != null && !sessionFatal) {
        recordFatal(ObserveCrashText.launchError(error, sessionBundle ?: ObserveBundle.UNKNOWN))
      }
      failed
    }
    if (recorded) persistNow()
  }

  /**
   * Records a JavaScript error. A fatal one is written before returning and counted once per
   * session; non-fatal ones are deduplicated by type and top frames, at most 25 per session.
   */
  fun recordJsError(name: String, message: String, stack: String, fatal: Boolean) {
    synchronized(lock) {
      if (!collecting || (fatal && sessionFatal)) return
      val report = ObserveCrashText.jsError(fatal, name, message, stack, sessionBundle ?: ObserveBundle.UNKNOWN)
      if (fatal) {
        recordFatal(report)
      } else {
        val signature = (listOf(report.exceptionType ?: "") + report.frames.take(3).map { it.signature }).joinToString("|")
        if (jsErrors.size >= MAX_JS_ERRORS || !jsErrors.add(signature)) return
        appendCrash(report, currentSession, clock())
      }
    }
    if (fatal) persistNow() else didRecord(DEBOUNCE)
  }

  /** Records an uncaught JVM exception before the process dies; called by ObserveUncaughtHandler. */
  fun recordJvmCrash(error: Throwable) {
    synchronized(lock) {
      if (!collecting || sessionFatal) return
      recordFatal(ObserveCrashText.throwable(error, app.appId, sessionBundle ?: ObserveBundle.UNKNOWN))
    }
    persistNow()
  }

  /** Reads OS exit reports on the I/O thread, only while collecting. */
  fun recordExitsAsync(source: () -> List<ObserveExit>) {
    ioExecutor.execute {
      if (!isCollecting) return@execute
      val exits = try {
        source()
      } catch (error: Exception) {
        log("could not read process exit reasons", error)
        return@execute
      }
      recordExits(exits)
    }
  }

  /**
   * Records exits newer than the last check, attributed through the session ring. Exits of a session
   * that already recorded a fatal crash are skipped. On the first check only attributed exits count:
   * an unattributed one may predate collection.
   */
  fun recordExits(exits: List<ObserveExit>) {
    val sessions = synchronized(lock) {
      if (!collecting) return
      ring.toList()
    }
    val checked = synchronized(fileLock) {
      runCatching { file(EXITS_CHECKED).readText().trim().toLong() }.getOrNull()
    }
    // Traces are parsed without holding `lock`, so recording on other threads never waits for them.
    val reports = exits.sortedBy { it.timestamp }.mapNotNull { exit ->
      if (exit.pid == processId || (checked != null && exit.timestamp <= checked)) return@mapNotNull null
      val session = ObserveSessions.attribute(sessions, exit.pid, exit.timestamp)
      if ((checked == null && session == null) || session?.crashed == true) return@mapNotNull null
      Triple(exit, session, ObserveExitReport.report(exit, session, app.appId))
    }
    synchronized(lock) {
      if (!collecting) return
      for ((exit, session, report) in reports) {
        // A fatal crash recorded meanwhile (or by an earlier exit) wins.
        if (session != null && ring.any { it.sessionId == session.sessionId && it.crashed }) continue
        val eventId = ObserveCrashText.exitEventId(exit.pid, exit.timestamp, exit.reason.wire)
        appendCrash(report, session?.sessionId ?: currentSession, exit.timestamp, eventId)
        if (report.fatal && session != null) markCrashed(session.sessionId)
      }
      val marker = maxOf(checked ?: clock(), exits.maxOfOrNull { it.timestamp } ?: 0L)
      synchronized(fileLock) {
        try {
          ensureDirectory()
          writeAtomically(file(EXITS_CHECKED), marker.toString().toByteArray())
        } catch (error: Exception) {
          log("could not store the exit check", error)
        }
      }
    }
    persistNow()
    // Traces can take longer to read than the upload after selection: send the exits on their own.
    if (reports.isNotEmpty()) scheduleUpload(AFTER_SELECTION)
  }

  fun foreground() = scheduleUpload(AFTER_FOREGROUND)

  fun setConsent(granted: Boolean) {
    val recorded = synchronized(lock) {
      consentValue = if (granted) ObserveConsent.GRANTED else ObserveConsent.DENIED
      generation += 1
      if (!granted) {
        uploadEpoch += 1
        scheduleToken += 1
        scheduledAt = null
        activeUpload?.cancel?.invoke()
        activeUpload = null
        failures = 0
        batchLimit = ObserveUploadPolicy.MAX_BATCH_EVENTS
        nextAllowedAt = 0
        queue.removeAll()
        selectionFailures.clear()
        ring.clear()
        jsErrors.clear()
      }
      synchronized(fileLock) {
        try {
          ensureDirectory()
          writeAtomically(file("consent"), (if (granted) "granted" else "denied").toByteArray())
        } catch (error: Exception) {
          log("could not store consent", error)
        }
        if (!granted) {
          // A write snapshotted before the withdrawal must not bring the events back.
          writtenGeneration = generation
          purgeLocalData()
        }
      }
      val bundle = sessionBundle
      if (granted && selected && !sessionRecorded && bundle != null) {
        sessionRecorded = append(ObserveEventType.SESSION_STARTED, bundle = bundle)
        if (sessionRecorded) addCurrentSession(bundle)
        sessionRecorded
      } else {
        false
      }
    }
    if (recorded) sessionDidStart()
  }

  fun queueStats(): Pair<Int, Int> = synchronized(lock) { queue.entries.size to queue.bytes }

  /** Must hold `lock`. Returns false when collection is off. */
  private fun append(
    type: ObserveEventType, updateId: String? = null, attempt: Int? = null, detail: String? = null,
    bundle: ObserveBundle? = null,
  ): Boolean {
    if (!collecting) return false
    val now = clock()
    val event = ObserveEvent(ObserveFormat.uuidV7(now), currentSession, type, now, updateId, attempt, detail, bundle)
    queue.append(ObserveQueueEntry.of(event), now)
    generation += 1
    return true
  }

  /** Must hold `lock`. */
  private fun appendCrash(report: ObserveCrashReport, crashedSessionId: String, at: Long, eventId: String = ObserveFormat.uuidV7(at)) {
    val event = ObserveEvent(eventId, crashedSessionId, ObserveEventType.CRASH, at, crash = report)
    queue.append(ObserveQueueEntry.of(event), clock())
    generation += 1
  }

  /**
   * Must hold `lock` while collecting. A session gets one fatal crash; OS reports for it are then
   * skipped, also when it crashed before a bundle was selected.
   */
  private fun recordFatal(report: ObserveCrashReport) {
    sessionFatal = true
    if (ring.none { it.sessionId == currentSession }) addCurrentSession(sessionBundle ?: ObserveBundle.UNKNOWN)
    markCrashed(currentSession)
    appendCrash(report, currentSession, clock())
  }

  /** Must hold `lock`. */
  private fun addCurrentSession(bundle: ObserveBundle) {
    ring.removeAll { it.sessionId == currentSession }
    ring.add(ObserveSessionRecord(currentSession, processId, startedAt, bundle, app.version, app.buildNumber, app.osVersion, sessionFatal))
    while (ring.size > ObserveSessions.CAPACITY) ring.removeAt(0)
  }

  /** Must hold `lock`. */
  private fun markCrashed(id: String) {
    val index = ring.indexOfFirst { it.sessionId == id }
    if (index >= 0) ring[index] = ring[index].copy(crashed = true)
  }

  private fun sessionDidStart() {
    ioExecutor.execute { persistRing() }
    didRecord(AFTER_SELECTION)
  }

  /** Writes the queue and the session ring before returning; the process may die next. */
  private fun persistNow() {
    persist()
    persistRing()
  }

  /** Writes the session ring. Small, so it is written while holding `lock`, which also orders it with withdrawal. */
  private fun persistRing() {
    synchronized(lock) {
      if (!collecting) return
      val data = ObserveSessions.serialized(ring)
      synchronized(fileLock) {
        try {
          ensureDirectory()
          writeAtomically(file(SESSIONS), data)
        } catch (error: Exception) {
          log("could not write the session ring", error)
        }
      }
    }
  }

  private fun didRecord(uploadAfter: Double) {
    schedulePersist()
    scheduleUpload(uploadAfter)
  }

  // Persistence

  private fun file(name: String) = File(directory, name)

  private fun schedulePersist() {
    synchronized(lock) {
      if (persistScheduled) return
      persistScheduled = true
    }
    ioExecutor.execute {
      synchronized(lock) { persistScheduled = false }
      persist()
    }
  }

  /** Writes the current queue. Errors are logged and never thrown: bootstrap must not fail here. */
  fun persist() {
    val snapshot = synchronized(lock) { Snapshot(generation, queue.serialized(), queue.isEmpty, collecting) }
    synchronized(fileLock) {
      if (!snapshot.allowed || snapshot.generation <= writtenGeneration) return
      try {
        if (snapshot.empty) {
          file("queue").delete()
        } else {
          ensureDirectory()
          writeAtomically(file("queue"), snapshot.data)
        }
        writtenGeneration = snapshot.generation
      } catch (error: Exception) {
        log("could not write the event queue", error)
      }
    }
  }

  private class Snapshot(val generation: Long, val data: ByteArray, val empty: Boolean, val allowed: Boolean)

  /** Must hold `fileLock`. */
  private fun purgeLocalData() {
    installId = null
    for (name in listOf("queue", "install-id", SESSIONS, EXITS_CHECKED)) {
      val path = file(name)
      if (path.exists() && !path.delete()) log("could not remove local observation data", null)
    }
  }

  /** Must hold `fileLock`. */
  private fun ensureDirectory() {
    if (!directory.isDirectory && !directory.mkdirs()) throw IOException("cannot create $directory")
  }

  /** A random install id, separate from NitroOTA's. Must hold `lock` to serialize with withdrawal. */
  private fun currentInstallId(): String = synchronized(fileLock) { readOrCreateInstallId() }

  /** Must hold `fileLock`. */
  private fun readOrCreateInstallId(): String {
    installId?.let { return it }
    val stored = runCatching { file("install-id").readText().trim().lowercase() }.getOrNull()
    if (stored != null && ObserveFormat.isUUID(stored)) {
      installId = stored
      return stored
    }
    val created = UUID.randomUUID().toString().lowercase()
    try {
      ensureDirectory()
      writeAtomically(file("install-id"), created.toByteArray())
    } catch (error: Exception) {
      log("could not store the install id", error)
    }
    installId = created
    return created
  }

  // Upload

  /** Uploads in the background and reports whether the queue is empty afterwards. */
  fun flush(completion: (Boolean) -> Unit) {
    val epoch = synchronized(lock) { uploadEpoch.takeIf { collecting } }
    uploadExecutor.execute { completion(epoch?.let(::drain) ?: false) }
  }

  fun scheduleUpload(afterSeconds: Double, expectedEpoch: Long? = null) {
    if (!scheduling) return
    val now = clock()
    val token: Long
    val epoch: Long
    val delay: Long
    synchronized(lock) {
      if (!collecting || (expectedEpoch != null && expectedEpoch != uploadEpoch)) return
      val target = maxOf(now + (afterSeconds * 1000).toLong(), nextAllowedAt)
      val current = scheduledAt
      // An earlier timer still covers this request unless a backoff now starts after it.
      if (current != null && current <= target && current >= nextAllowedAt) return
      scheduledAt = target
      scheduleToken += 1
      token = scheduleToken
      epoch = uploadEpoch
      delay = target - now
    }
    uploadExecutor.schedule({
      val current = synchronized(lock) {
        if (scheduleToken != token) return@synchronized false
        scheduledAt = null
        true
      }
      if (current) drain(epoch)
    }, delay, TimeUnit.MILLISECONDS)
  }

  /**
   * Sends batches until the queue is empty or an upload must wait. Runs on the upload thread, so
   * only one request is ever in flight.
   */
  fun drain(): Boolean = drain(synchronized(lock) { uploadEpoch })

  private data class PendingBatch(
    val upload: ObserveUpload,
    val entries: List<ObserveQueueEntry>,
    val limit: Int,
    val failures: Int,
  )

  private fun drain(epoch: Long): Boolean {
    repeat(200) {
      val pending = synchronized(lock) {
        val now = clock()
        if (!collecting || epoch != uploadEpoch || now < nextAllowedAt) return false
        queue.prune(now)
        if (queue.isEmpty) return true
        val installId = currentInstallId()
        val overhead = ObserveEnvelope.json(app, installId, now, emptyList()).toByteArray().size
        val batch = queue.batch(batchLimit, ObserveUploadPolicy.MAX_BATCH_BYTES, overhead)
        if (batch.isEmpty()) return true
        val body = ObserveEnvelope.json(app, installId, now, batch.map { it.json })
        val upload = transport.prepare(configuration.ingestUrl, configuration.ingestKey, body.toByteArray(Charsets.UTF_8))
        activeUpload = upload
        PendingBatch(upload, batch, batchLimit, failures)
      }
      val response = try {
        pending.upload.awaitResponse()
      } catch (error: Exception) {
        log("upload failed", error)
        ObserveResponse(null, null)
      }
      val outcome = ObserveUploadPolicy.outcome(
        response.status, response.retryAfter, pending.entries.size, pending.limit, pending.failures, random(),
      )
      synchronized(lock) {
        if (epoch != uploadEpoch) return false
        activeUpload = null
        if (outcome.removeBatch) {
          queue.remove(pending.entries.map { it.eventId }.toSet())
          generation += 1
        }
        failures = outcome.failures
        batchLimit = outcome.batchLimit
        outcome.retryAfter?.let { nextAllowedAt = clock() + (it * 1000).toLong() }
      }
      if (outcome.removeBatch) schedulePersist()
      val delay = outcome.retryAfter
      if (delay != null) {
        log(response.status?.let { "upload deferred after HTTP $it" } ?: "upload deferred after a network error", null)
        scheduleUpload(delay, expectedEpoch = epoch)
        return false
      }
    }
    return synchronized(lock) { queue.isEmpty }
  }

  /** Waits for scheduled writes; for tests. */
  fun waitForWrites() {
    ioExecutor.submit {}.get()
  }

  companion object {
    const val DEBOUNCE = 10.0
    const val AFTER_SELECTION = 3.0
    const val AFTER_FOREGROUND = 2.0
    const val MAX_JS_ERRORS = 25
    private const val SESSIONS = "sessions"
    private const val EXITS_CHECKED = "exits-checked"

    private fun daemon(name: String) = ThreadFactory { runnable ->
      Thread(runnable, name).apply {
        isDaemon = true
        priority = Thread.NORM_PRIORITY - 1
      }
    }

    private fun writeAtomically(destination: File, bytes: ByteArray) {
      val temp = File(destination.parentFile, UUID.randomUUID().toString() + ".tmp")
      try {
        FileOutputStream(temp).use { output ->
          output.write(bytes)
          output.fd.sync()
        }
        Files.move(temp.toPath(), destination.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
      } finally {
        temp.delete()
      }
    }
  }
}
