package com.margelo.nitro.observe

import java.io.File
import java.net.URI
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.system.exitProcess

// Plain-JVM tests for the queue, mapping, envelope, upload and crash logic. Envelopes are checked by
// string shape here; test/kotlin.sh also validates a sample against the Cloud contract with bun.

private var checks = 0
private var failures = 0

private fun expect(condition: Boolean, message: String) {
  checks += 1
  if (!condition) {
    failures += 1
    val line = Throwable().stackTrace.getOrNull(1)?.lineNumber
    System.err.println("FAIL line $line: $message")
  }
}

private const val UPDATE_A = "019a0000-0000-7000-8000-00000000000a"
private const val UPDATE_B = "019a0000-0000-7000-8000-00000000000b"
private val DIGEST = "ab".repeat(32)
private const val DAY = 24L * 60 * 60 * 1000

private fun entry(type: ObserveEventType, at: Long, padding: Int = 0): ObserveQueueEntry {
  val id = ObserveFormat.uuidV7(at)
  return ObserveQueueEntry.of(ObserveEvent(id, id, type, at, detail = if (padding > 0) "x".repeat(padding) else null))
}

/** Pulls `"key":"value"` or `"key":number` pairs out of flat JSON produced by our own encoder. */
private fun field(json: String, key: String): String? {
  val match = Regex("\"" + Regex.escape(key) + "\":(\"([^\"]*)\"|(\\d+))").find(json) ?: return null
  return match.groupValues[2].ifEmpty { match.groupValues[3] }
}

private fun topKeys(json: String): List<String> {
  // Keys at depth one of an object.
  val keys = mutableListOf<String>()
  var depth = 0
  var index = 0
  var inString = false
  while (index < json.length) {
    val char = json[index]
    if (inString) {
      if (char == '\\') index += 1 else if (char == '"') inString = false
    } else when (char) {
      '{', '[' -> depth += 1
      '}', ']' -> depth -= 1
      '"' -> {
        if (depth == 1 && (json[index - 1] == '{' || json[index - 1] == ',')) {
          val end = json.indexOf('"', index + 1)
          keys += json.substring(index + 1, end)
          index = end
        } else {
          inString = true
        }
      }
    }
    index += 1
  }
  return keys
}

/** Splits the pre-encoded event objects out of an envelope's `events` array. */
private fun events(envelope: String): List<String> {
  val start = envelope.indexOf("\"events\":[") + "\"events\":[".length
  val result = mutableListOf<String>()
  var depth = 0
  var begin = -1
  var inString = false
  var index = start
  while (index < envelope.length) {
    val char = envelope[index]
    if (inString) {
      if (char == '\\') index += 1 else if (char == '"') inString = false
    } else when (char) {
      '"' -> inString = true
      '{' -> { if (depth == 0) begin = index; depth += 1 }
      '}' -> { depth -= 1; if (depth == 0) result += envelope.substring(begin, index + 1) }
      ']' -> if (depth == 0) return result
    }
    index += 1
  }
  return result
}

private class FakeServer {
  val responses = ArrayDeque<ObserveResponse>()
  val bodies = mutableListOf<String>()
  val keys = mutableListOf<String>()
  val urls = mutableListOf<URI>()

  fun post(url: URI, ingestKey: String, body: ByteArray): ObserveResponse {
    urls += url
    keys += ingestKey
    bodies += String(body, Charsets.UTF_8)
    return responses.removeFirstOrNull() ?: ObserveResponse(202, null)
  }

  val events: List<String> get() = bodies.flatMap(::events)
  val types: List<String?> get() = events.map { field(it, "type") }
}

private class Clock {
  var now = 1_780_000_000_000L
}

private val app = ObserveAppInfo.make(
  "com.example.nitroui", "android", "1.2.3", "45", DIGEST, "production", "15", "Pixel 7a",
)!!

private fun configuration(requireConsent: Boolean) = ObserveConfiguration.make(
  "https://cloud.example.com/base/", "nik_testkey0123456789", requireConsent, false, null,
)!!

private fun makeClient(
  directory: File, server: FakeServer, clock: Clock, requireConsent: Boolean = false, pid: Int = 0, scheduling: Boolean = false,
) =
  ObserveClient(
    configuration(requireConsent), app, directory, clock = { clock.now }, random = { 0.5 }, scheduling = scheduling,
    processId = pid,
    transport = ObserveTransport { url, key, body ->
      val response = server.post(url, key, body)
      ObserveUpload({ response }, {})
    },
  )

private fun files(directory: File) = (directory.list() ?: emptyArray()).sorted()

fun main(args: Array<String>) {
  val root = File(args[0])
  val sample = args.getOrNull(1)?.let(::File)
  formats()
  configurationRules()
  mapping()
  queueCaps()
  backoff()
  envelopeShape(File(root, "envelope"), sample)
  sessionOrdering(File(root, "ordering"))
  uploadResponses(File(root, "upload"))
  consent(File(root, "consent"))
  withdrawalDuringUpload(File(root, "withdrawal"))
  launchFailure(File(root, "failure"))
  crashText()
  throwableReports()
  anrDumps()
  tombstones()
  uncaughtHandler()
  sessionRing()
  jsErrors(File(root, "js-errors"))
  exits(File(root, "exits"))
  crashConsent(File(root, "crash-consent"))
  reloadStartsSession(File(root, "reload"))
  crashBatches(File(root, "crash-batches"))
  jvmCrashBeforeSelection(File(root, "jvm-before-selection"))
  exitsUploadOnTheirOwn(File(root, "exits-upload"))
  println("nitro-observe Kotlin: ${checks - failures}/$checks checks passed")
  if (failures > 0) exitProcess(1)
}

private fun formats() {
  expect(ObserveFormat.timestamp(0) == "1970-01-01T00:00:00.000Z", "epoch timestamp")
  expect(ObserveFormat.timestamp(1_780_000_000_123) == "2026-05-28T20:26:40.123Z", "timestamp")
  expect(ObserveFormat.timestamp(951_782_400_000) == "2000-02-29T00:00:00.000Z", "leap day")
  val id = ObserveFormat.uuidV7(1_780_000_000_123)
  expect(ObserveFormat.isUUIDv7(id), "uuid v7 format $id")
  expect(id.startsWith("019e"), "uuid v7 carries the time $id")
  expect(ObserveFormat.updateId(UPDATE_A.uppercase()) == UPDATE_A, "update ids are lowercased")
  expect(ObserveFormat.updateId("not-an-id") == null, "invalid update id")
  expect(ObserveFormat.versionToken("1.0 (beta)") == "1.0beta", "version token")
  expect(ObserveFormat.versionToken("") == "0", "empty version")
  expect(ObserveFormat.osVersion("15") == "15", "os version without minor")
  expect(ObserveFormat.osVersion("8.1.0") == "8.1", "os version with patch")
  expect(ObserveFormat.osVersion("Baklava") == "0", "codename")
  expect(ObserveJson.quote("a\"b\\c\nd\u0001") == "\"a\\\"b\\\\c\\nd\\u0001\"", "string escaping")
}

private fun configurationRules() {
  val valid = ObserveConfiguration.make("https://cloud.example.com/", "nik_testkey0123456789", true, false, null)
  expect(valid?.ingestUrl.toString() == "https://cloud.example.com/v1/ingest/events", "ingest URL ${valid?.ingestUrl}")
  expect(valid?.requireConsent == true, "requireConsent")
  fun parse(endpoint: String, key: String = "nik_testkey0123456789", loopback: Boolean, host: String?) =
    ObserveConfiguration.make(endpoint, key, false, loopback, host) != null
  expect(!parse("http://cloud.example.com", loopback = true, host = "10.0.2.2"), "plain http is refused")
  expect(parse("http://10.0.2.2:28790", loopback = true, host = "10.0.2.2"), "emulator loopback")
  expect(!parse("http://10.0.2.2:28790", loopback = false, host = "10.0.2.2"), "loopback needs testOnlyLoopback")
  expect(!parse("http://127.0.0.1:28790", loopback = true, host = "10.0.2.2"), "only the platform loopback")
  expect(!parse("https://cloud.example.com?x=1", loopback = false, host = null), "query refused")
  expect(!parse("https://user:pw@cloud.example.com", loopback = false, host = null), "credentials refused")
  expect(!parse("https://cloud.example.com", key = "secret", loopback = false, host = null), "bad key refused")
  expect(!parse("not a url", loopback = false, host = null), "invalid URL")
}

private fun mapping() {
  fun map(type: String, id: String? = UPDATE_A, detail: String? = null) = ObserveMapping.notice(type, id, detail)
  expect(map("checked") == ObserveNoticeEvent(ObserveEventType.OTA_OFFERED, UPDATE_A), "checked with id")
  expect(map("checked", null) == null, "checked without id is ignored")
  expect(map("staged") == ObserveNoticeEvent(ObserveEventType.OTA_STAGED, UPDATE_A), "staged")
  expect(map("launchStarted", UPDATE_A, "2") == ObserveNoticeEvent(ObserveEventType.OTA_EXECUTED, UPDATE_A, 2), "attempt")
  expect(map("launchStarted", UPDATE_A, "500")?.attempt == 100, "attempt is capped")
  expect(map("ready") == ObserveNoticeEvent(ObserveEventType.OTA_READY, UPDATE_A), "ready")
  expect(map("rejected", UPDATE_A, "quarantined")?.detail == "quarantined", "plain code")
  expect(map("rejected", null, "NitroOTA: wrong-key")?.detail == "wrong-key", "NitroOTA message")
  expect(map("rejected", null, "network")?.detail == "network", "network code")
  expect(map("rejected", null, "Unable to resolve host \"ota.example.com\"")?.detail == "other", "free text")
  expect(map("rejected", null, "NitroOTA: something-new")?.detail == "other", "unknown code")
  expect(
    map("rolledBack", UPDATE_A, "attempt-limit") ==
      ObserveNoticeEvent(ObserveEventType.OTA_ROLLED_BACK, UPDATE_A, detail = "attempt-limit"),
    "rolled back",
  )
  expect(map("rolledBack", UPDATE_A, "launch-failed")?.detail == "launch-failed", "launch failed")
  expect(map("downloadProgress") == null, "progress ignored")
  expect(map("foreground", null) == null, "foreground ignored")
  expect(map("staged", "garbage")?.updateId == null, "invalid update id is omitted")
}

private fun queueCaps() {
  val now = 1_780_000_000_000L
  val offered = entry(ObserveEventType.OTA_OFFERED, now - 5_000, 300)
  val staged = entry(ObserveEventType.OTA_STAGED, now - 4_000, 300)
  val ready = entry(ObserveEventType.OTA_READY, now - 6_000, 300)
  val failed = entry(ObserveEventType.LAUNCH_FAILED, now - 7_000, 300)
  // Room for these four events and less than one more.
  val limit = listOf(offered, staged, ready, failed).sumOf { it.bytes } + 50
  val queue = ObserveQueue(limit)
  for (item in listOf(offered, staged, ready, failed)) queue.append(item, now)
  expect(queue.entries.size == 4, "four events fit")
  queue.append(entry(ObserveEventType.OTA_REJECTED, now, 300), now)
  expect(offered !in queue.entries, "the oldest low-priority event goes first")
  expect(staged in queue.entries, "a newer low-priority event stays")
  expect(queue.bytes <= limit, "byte cap")
  queue.append(entry(ObserveEventType.OTA_ROLLED_BACK, now, 300), now)
  expect(staged !in queue.entries, "low priority before medium")
  expect(ready in queue.entries && failed in queue.entries, "higher priorities stay")
  queue.append(entry(ObserveEventType.LAUNCH_FALLBACK, now, 300), now)
  expect(ready !in queue.entries, "medium before high")
  expect(failed in queue.entries, "high priority stays")
  expect(queue.bytes == queue.entries.sumOf { it.bytes }, "byte accounting")

  val aged = ObserveQueue()
  aged.append(entry(ObserveEventType.LAUNCH_FAILED, now - 8 * DAY), now - 8 * DAY)
  aged.append(entry(ObserveEventType.OTA_OFFERED, now - 6 * DAY), now - 6 * DAY)
  aged.prune(now)
  expect(aged.entries.map { it.type } == listOf(ObserveEventType.OTA_OFFERED), "events older than seven days are dropped")
  expect(ObserveQueue.load(aged.serialized(), now + 2 * DAY).isEmpty, "expiry also applies on load")
  val round = ObserveQueue.load(aged.serialized(), now)
  expect(round.entries == aged.entries && round.bytes == aged.bytes, "serialization round trip")
  expect(ObserveQueue.load("garbage\n1\tx\n".toByteArray(), now).isEmpty, "foreign file ignored")

  val big = ObserveQueue()
  for (index in 0 until 120) big.append(entry(ObserveEventType.OTA_READY, now + index, 1_400), now)
  val batch = big.batch(50, ObserveUploadPolicy.MAX_BATCH_BYTES, 300)
  val size = 300 + batch.sumOf { it.json.toByteArray().size } + batch.size - 1
  expect(batch.size < 50 && size <= ObserveUploadPolicy.MAX_BATCH_BYTES, "batch byte cap (${batch.size}, $size)")
  expect(big.batch(5, 1_000_000, 0).size == 5, "batch event cap")
  expect(batch.first() == big.entries.first(), "batches start with the oldest event")
}

private fun backoff() {
  expect(ObserveUploadPolicy.backoff(1, 1.0) == 5.0, "first retry at most 5 s")
  expect(ObserveUploadPolicy.backoff(1, 0.0) == 2.5, "jitter lower bound")
  expect(ObserveUploadPolicy.backoff(2, 1.0) == 10.0, "doubles")
  expect(ObserveUploadPolicy.backoff(5, 1.0) == 80.0, "fifth retry")
  expect(ObserveUploadPolicy.backoff(30, 1.0) == 1800.0, "capped at 30 min")
  expect(ObserveUploadPolicy.backoff(30, 0.0) == 900.0, "jitter at cap")
  fun outcome(status: Int?, retry: Double? = null, count: Int = 10, limit: Int = 50, failures: Int = 0) =
    ObserveUploadPolicy.outcome(status, retry, count, limit, failures, 1.0)
  expect(outcome(202, failures = 3) == ObserveUploadOutcome(true, 0, 50, null), "202")
  expect(outcome(400).removeBatch && outcome(400).retryAfter == null, "400 drops the batch")
  expect(outcome(413, count = 10) == ObserveUploadOutcome(false, 0, 5, null), "413 halves")
  expect(outcome(413, count = 1).removeBatch, "413 with one event drops it")
  expect(outcome(401) == ObserveUploadOutcome(false, 1, 50, 1800.0), "401 waits the maximum")
  expect(outcome(403).retryAfter == 1800.0, "403 waits the maximum")
  expect(outcome(429, retry = 42.0).retryAfter == 42.0, "429 honors Retry-After")
  expect(outcome(429, retry = 999_999.0).retryAfter == 1800.0, "Retry-After is capped")
  expect(outcome(429).retryAfter == 5.0, "429 without Retry-After backs off")
  expect(outcome(503, failures = 2).retryAfter == 20.0 && !outcome(503).removeBatch, "5xx backs off")
  expect(outcome(null, failures = 1).retryAfter == 10.0, "network error backs off")
  expect(outcome(202, limit = 6).batchLimit == 12, "success grows a reduced batch")
  expect(ObserveUploadPolicy.parseRetryAfter(" 120 ") == 120.0, "Retry-After seconds")
  expect(ObserveUploadPolicy.parseRetryAfter("Wed, 21 Oct 2026 07:28:00 GMT") == null, "Retry-After date")
}

private fun envelopeShape(directory: File, sample: File?) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock)
  client.recordOtaNotice("checked", UPDATE_B, null)
  client.bundleSelected(UPDATE_A, DIGEST)
  client.recordOtaNotice("launchStarted", UPDATE_A, "1")
  client.recordOtaNotice("rejected", null, "NitroOTA: http")
  expect(client.drain(), "drain empties the queue")
  expect(server.urls.firstOrNull()?.toString() == "https://cloud.example.com/base/v1/ingest/events", "ingest path")
  expect(server.keys.firstOrNull() == "nik_testkey0123456789", "ingest key header value")
  val body = server.bodies.firstOrNull() ?: return expect(false, "no request")
  expect(topKeys(body) == listOf("schema", "sdk", "app", "device", "installId", "sentAt", "events"), "envelope keys ${topKeys(body)}")
  expect(body.startsWith("{\"schema\":2,\"sdk\":{\"name\":\"nitro-observe\",\"version\":\"0.2.0\"},"), "schema and sdk")
  expect(
    body.contains(
      "\"app\":{\"appId\":\"com.example.nitroui\",\"platform\":\"android\",\"version\":\"1.2.3\"," +
        "\"buildNumber\":\"45\",\"runtimeFingerprint\":\"$DIGEST\",\"channel\":\"production\"}," +
        "\"device\":{\"osVersion\":\"15\",\"model\":\"Pixel 7a\"}",
    ),
    "app and device",
  )
  val installId = field(body, "installId") ?: ""
  expect(ObserveFormat.isUUID(installId), "install id")
  expect(field(body, "sentAt") == ObserveFormat.timestamp(clock.now), "sentAt")
  expect(server.types == listOf("ota_offered", "session_started", "ota_executed", "ota_rejected"), "event order ${server.types}")
  val allowed = setOf("eventId", "sessionId", "type", "at", "updateId", "attempt", "detail", "bundle", "crash")
  for (event in server.events) {
    expect(allowed.containsAll(topKeys(event)), "event keys ${topKeys(event)}")
    expect(field(event, "sessionId") == client.sessionId, "session id")
    expect(ObserveFormat.isUUIDv7(field(event, "eventId") ?: ""), "event id")
  }
  val events = server.events
  expect(events[1].endsWith("\"bundle\":{\"source\":\"ota\",\"updateId\":\"$UPDATE_A\",\"sha256\":\"$DIGEST\"}}"), "bundle ${events[1]}")
  expect(field(events[2], "attempt") == "1", "attempt")
  expect(field(events[3], "detail") == "http" && field(events[3], "updateId") == null, "detail")
  expect(File(directory, "install-id").readText() == installId, "install id persisted")
  if (sample != null) {
    val raw = ObserveEnvelope.json(
      app, installId, clock.now,
      listOf(
        ObserveEvent(ObserveFormat.uuidV7(clock.now), client.sessionId, ObserveEventType.SESSION_STARTED, clock.now, bundle = ObserveBundle.of(null, DIGEST)).json,
        ObserveEvent(ObserveFormat.uuidV7(clock.now), client.sessionId, ObserveEventType.OTA_EXECUTED, clock.now, UPDATE_A, 2).json,
        ObserveEvent(ObserveFormat.uuidV7(clock.now), client.sessionId, ObserveEventType.LAUNCH_FALLBACK, clock.now, UPDATE_B, detail = "invalid-bundle").json,
      ) + sampleCrashes(client.sessionId, clock.now).map { report ->
        ObserveEvent(ObserveFormat.uuidV7(clock.now), client.sessionId, ObserveEventType.CRASH, clock.now - 60_000, crash = report).json
      },
    )
    sample.writeText(raw)
  }
}

private fun sessionOrdering(directory: File) {
  val server = FakeServer()
  val client = makeClient(directory, server, Clock())
  client.recordOtaNotice("rolledBack", UPDATE_B, "attempt-limit")
  client.recordOtaNotice("rejected", UPDATE_A, "invalid-bundle")
  client.bundleSelected(null, null)
  client.recordOtaNotice("rejected", null, "network")
  client.drain()
  expect(
    server.types == listOf(
      "ota_rolled_back", "ota_rejected", "session_started", "launch_fallback", "launch_fallback", "ota_rejected",
    ),
    "ordering ${server.types}",
  )
  val events = server.events
  expect(events[2].endsWith("\"bundle\":{\"source\":\"embedded\"}}"), "embedded bundle")
  expect(field(events[3], "updateId") == UPDATE_B && field(events[3], "detail") == "attempt-limit", "first fallback")
  expect(field(events[4], "updateId") == UPDATE_A && field(events[4], "detail") == "invalid-bundle", "second fallback")
}

private fun uploadResponses(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock)
  for (index in 0 until 60) {
    client.recordOtaNotice("staged", UPDATE_A, null)
    clock.now += index
  }
  server.responses += ObserveResponse(503, null)
  expect(!client.drain(), "5xx keeps the events")
  expect(client.queueStats().first == 60, "nothing removed after 5xx")
  expect(!client.drain(), "backoff blocks the next upload")
  expect(server.bodies.size == 1, "no request during backoff")
  clock.now += 6_000
  server.responses += ObserveResponse(413, null)
  server.responses += ObserveResponse(400, null)
  expect(client.drain(), "413 then 400 then 202 drains")
  val counts = server.bodies.map { events(it).size }
  expect(counts == listOf(50, 50, 25, 25, 10), "batch sizes $counts")
  expect(client.queueStats().first == 0, "queue empty")
  client.waitForWrites()
  expect("queue" !in files(directory), "empty queue file removed")

  client.recordOtaNotice("ready", UPDATE_A, null)
  server.responses += ObserveResponse(401, null)
  expect(!client.drain(), "401 keeps the events")
  clock.now += 29 * 60 * 1000
  expect(!client.drain() && server.bodies.size == 6, "401 waits thirty minutes")
  clock.now += 60 * 1000
  server.responses += ObserveResponse(429, 120.0)
  expect(!client.drain(), "429")
  clock.now += 119_000
  expect(!client.drain() && server.bodies.size == 7, "429 honors Retry-After")
  clock.now += 1_000
  expect(client.drain() && client.queueStats().first == 0, "accepted after Retry-After")
}

private fun consent(root: File) {
  val server = FakeServer()
  val clock = Clock()
  val directory = File(root, "required")
  val client = makeClient(directory, server, clock, requireConsent = true)
  expect(client.consent == ObserveConsent.UNSET, "consent starts unset")
  client.recordOtaNotice("rolledBack", UPDATE_B, "attempt-limit")
  client.bundleSelected(UPDATE_A, DIGEST)
  client.launchFailed()
  client.persist()
  client.waitForWrites()
  expect(client.queueStats().first == 0, "nothing recorded without consent")
  expect(!client.drain() && server.bodies.isEmpty(), "nothing uploaded without consent")
  expect(!directory.exists(), "no files without consent")

  client.setConsent(true)
  expect(client.consent == ObserveConsent.GRANTED, "granted")
  expect(client.queueStats().first == 1, "granting records the running session")
  client.recordOtaNotice("ready", UPDATE_A, null)
  client.waitForWrites()
  expect(files(directory) == listOf("consent", "queue", "sessions"), "queue and ring written after consent ${files(directory)}")
  expect(client.drain(), "uploads after consent")
  expect(server.types == listOf("session_started", "ota_ready"), "no events from before consent")
  client.recordOtaNotice("ready", UPDATE_A, null)
  client.waitForWrites()
  client.setConsent(false)
  client.waitForWrites()
  expect(client.consent == ObserveConsent.DENIED, "denied")
  expect(client.queueStats().first == 0, "queue cleared")
  expect(files(directory) == listOf("consent"), "queue and install id deleted ${files(directory)}")
  expect(File(directory, "consent").readText() == "denied", "consent persisted")
  client.recordOtaNotice("ready", UPDATE_A, null)
  expect(client.queueStats().first == 0, "nothing recorded after withdrawal")

  File(directory, "queue").writeText("old queue")
  File(directory, "install-id").writeText(UUID.randomUUID().toString())
  val reopened = makeClient(directory, server, clock, requireConsent = true)
  expect(reopened.consent == ObserveConsent.DENIED, "consent survives restart")
  expect(files(directory) == listOf("consent"), "restart finishes an interrupted withdrawal")
  expect(reopened.sessionId != client.sessionId, "new session per process")

  val collecting = makeClient(File(root, "optional"), server, clock)
  collecting.recordOtaNotice("staged", UPDATE_A, null)
  expect(collecting.consent == ObserveConsent.UNSET && collecting.queueStats().first == 1, "collects by default without requireConsent")
  collecting.setConsent(false)
  collecting.recordOtaNotice("staged", UPDATE_A, null)
  expect(collecting.queueStats().first == 0, "denial also stops a default collection")
}

private fun withdrawalDuringUpload(directory: File) {
  val entered = CountDownLatch(1)
  val cancelled = CountDownLatch(1)
  val releaseResponse = CountDownLatch(1)
  val firstFinished = CountDownLatch(1)
  val queuedFinished = CountDownLatch(1)
  val deniedFinished = CountDownLatch(1)
  val server = FakeServer()
  val clock = Clock()
  val client = ObserveClient(
    configuration(requireConsent = true), app, directory, clock = { clock.now }, random = { 0.5 }, scheduling = false,
    transport = ObserveTransport { url, key, body ->
      val first = server.bodies.isEmpty()
      val response = server.post(url, key, body)
      ObserveUpload(awaitResponse = {
        if (first) {
          entered.countDown()
          releaseResponse.await(5, TimeUnit.SECONDS)
          // A response racing with cancellation must never install backoff for the next consent.
          ObserveResponse(429, 120.0)
        } else {
          response
        }
      }, cancel = { cancelled.countDown() })
    },
  )
  client.setConsent(true)
  client.recordOtaNotice("staged", UPDATE_A, null)
  client.waitForWrites()
  client.flush { firstFinished.countDown() }
  if (!entered.await(5, TimeUnit.SECONDS)) return expect(false, "upload started")
  val oldInstallId = field(server.bodies.single(), "installId")
  client.flush { queuedFinished.countDown() }

  client.setConsent(false)
  expect(cancelled.await(1, TimeUnit.SECONDS), "withdrawal cancels the in-flight transport")
  expect(client.queueStats().first == 0 && files(directory) == listOf("consent"), "withdrawal wipes queue and id")
  client.flush { deniedFinished.countDown() }
  client.setConsent(true)
  client.recordOtaNotice("ready", UPDATE_B, null)
  releaseResponse.countDown()
  val drainFinished = firstFinished.await(5, TimeUnit.SECONDS)
  val staleFlushFinished = queuedFinished.await(5, TimeUnit.SECONDS)
  val deniedFlushFinished = deniedFinished.await(5, TimeUnit.SECONDS)
  if (!drainFinished || !staleFlushFinished || !deniedFlushFinished) return expect(false, "old flushes finish")
  client.waitForWrites()
  expect(server.bodies.size == 1, "an old pending flush cannot send after regrant")
  expect("install-id" !in files(directory), "old flushes cannot recreate the install id")
  expect(client.drain(), "old response does not delay a newly authorized upload")
  expect(field(server.bodies.last(), "installId") != oldInstallId, "new consent gets a new install id")
  expect(field(server.events.last(), "updateId") == UPDATE_B, "only new events are sent under new consent")
}

private fun launchFailure(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock)
  client.bundleSelected(UPDATE_A, DIGEST)
  client.recordOtaNotice("rolledBack", UPDATE_A, "launch-failed")
  client.launchFailed()
  // No waitForWrites: launchFailed writes before returning.
  val loaded = ObserveQueue.load(File(directory, "queue").readBytes(), clock.now)
  expect(
    loaded.entries.map { it.type } == listOf(
      ObserveEventType.SESSION_STARTED, ObserveEventType.OTA_ROLLED_BACK, ObserveEventType.LAUNCH_FAILED,
    ),
    "queue on disk ${loaded.entries.map { it.type }}",
  )
  expect(field(loaded.entries.last().json, "updateId") == UPDATE_A, "launch_failed carries the running update")
  val restarted = makeClient(directory, server, clock)
  expect(restarted.queueStats().first == 3, "the next process uploads them")
  expect(restarted.drain() && server.events.size == 3, "uploaded by the next process")
}

// Crashes

private const val PACKAGE = "com.example.nitroui"
private const val APP_LIBRARY = "/data/app/~~abc==/com.example.nitroui-xyz==/lib/arm64/libapp.so"

private val hermesStack = listOf(
  "Error: boom",
  "    at inner (address at file:///data/user/0/com.example.nitroui/files/NitroOTA/main.hbc:1:772060)",
  "    at anonymous (native)",
  "    at outer (main.js:12:3)",
  "    at address at /data/user/0/dev.example/files/main.hbc:1:10",
  "garbage",
).joinToString("\n")

private fun crashText() {
  // The contract's parseHermesStack vectors.
  expect(
    ObserveCrashText.hermesStack(hermesStack) == listOf(
      ObserveFrame("js", function = "inner", file = "main.hbc", line = 1, column = 772060),
      ObserveFrame("js", function = "anonymous"),
      ObserveFrame("js", function = "outer", file = "main.js", line = 12, column = 3),
      ObserveFrame("js", file = "main.hbc", line = 1, column = 10),
    ),
    "Hermes stack ${ObserveCrashText.hermesStack(hermesStack)}",
  )
  expect(ObserveCrashText.hermesStack((1..100).joinToString("\n") { "at f$it (main.hbc:1:$it)" }).size == 64, "frames are capped")
  // The contract's scrubCrashMessage vectors.
  val scrubbed = ObserveCrashText.scrub(
    "User ana@example.com 4111111111111111 failed https://api.example/v1?token=x id 0b9a2c7e-6a57-4c0b-9f1e-3d3c0b3b9d11 /Users/someone/x\nnext",
  )
  expect(scrubbed == "User [email] [n] failed https://api.example/v1?[query] id [id] /Users/~/x next", "scrub $scrubbed")
  expect(ObserveCrashText.scrub("x".repeat(1000)).length == 300, "message cap")
  expect(ObserveCrashText.scrub("Error code 404") == "Error code 404", "short numbers stay")
  expect(ObserveCrashText.scrub("token: abc /data/user/0/dev.example/files") == "token: [redacted] /data/user/0/~/files", "secrets and app data paths")
  expect(ObserveCrashText.exceptionType("TypeError") == "TypeError", "plain error name")
  expect(ObserveCrashText.exceptionType("my error") == "Error", "free text name")
  expect(ObserveCrashText.exceptionType("") == "Error", "empty name")
  val launch = ObserveCrashText.launchError(
    "com.margelo.nitro.JSException: TypeError: x is undefined for ana@example.com\n$hermesStack", ObserveBundle.of(UPDATE_A, DIGEST),
  )
  expect(launch.kind == "js_fatal" && launch.exceptionType == "TypeError", "launch error type ${launch.exceptionType}")
  expect(launch.message == "x is undefined for [email]", "launch error message ${launch.message}")
  expect(launch.frames.size == 4 && launch.bundle.updateId == UPDATE_A, "launch error frames and bundle")
  expect(ObserveCrashText.launchError("java.lang.RuntimeException: boom", ObserveBundle.UNKNOWN).exceptionType == "java.lang.RuntimeException", "Java class kept when nothing is wrapped")
  expect(ObserveCrashText.launchError("Could not start", ObserveBundle.UNKNOWN).let { it.exceptionType == "Error" && it.message == "Could not start" }, "unnamed error")
  val wrapped = ObserveCrashText.launchError(
    "com.facebook.jni.CppException: Crash lab: launch failure\n\nError: Crash lab: launch failure\n$hermesStack", ObserveBundle.UNKNOWN,
  )
  expect(wrapped.exceptionType == "Error" && wrapped.message == "Crash lab: launch failure", "JavaScript error on a later line ${wrapped.exceptionType}")
  expect(wrapped.frames.size == 4, "frames of a wrapped launch error")
  expect(ObserveFormat.deviceModel("Pixel 7a") == "Pixel 7a", "model")
  expect(ObserveFormat.deviceModel("  Ana's phone\n") == "Anas phone", "model is reduced to the contract's characters")
  expect(ObserveFormat.deviceModel("’’") == null && ObserveFormat.deviceModel(null) == null, "no model")
  expect(ObserveFormat.deviceModel("M".repeat(100))?.length == 64, "model length")
  val id = ObserveCrashText.exitEventId(42, 1_780_000_000_000, "anr")
  expect(ObserveFormat.isUUIDv7(id) && id == ObserveCrashText.exitEventId(42, 1_780_000_000_000, "anr"), "exit ids are deterministic")
  expect(id != ObserveCrashText.exitEventId(43, 1_780_000_000_000, "anr") && id.startsWith("019e"), "exit ids carry pid and time")
}

private class LabException(message: String) : IllegalStateException(message)

private fun throwableReports() {
  val error = LabException("Crash for ana@example.com")
  error.stackTrace = arrayOf(
    StackTraceElement("$PACKAGE.MainActivity", "onCreate", "/src/MainActivity.kt", 42),
    StackTraceElement("android.app.Activity", "performCreate", null, -2),
  )
  val report = ObserveCrashText.throwable(error, PACKAGE, ObserveBundle.of(null, DIGEST))
  expect(report.kind == "native_crash" && report.fatal, "JVM crash is fatal")
  expect(report.exceptionType == LabException::class.java.name && report.message == "Crash for [email]", "type and scrubbed message")
  expect(
    report.frames == listOf(
      ObserveFrame("jvm", file = "MainActivity.kt", line = 42, symbol = "$PACKAGE.MainActivity.onCreate", inApp = true),
      ObserveFrame("jvm", symbol = "android.app.Activity.performCreate", inApp = false),
    ),
    "JVM frames ${report.frames}",
  )
  val json = report.json.let(ObserveJson::encode)
  expect(
    json.startsWith("{\"kind\":\"native_crash\",\"exception\":{\"type\":\"${LabException::class.java.name}\"},\"message\":\"Crash for [email]\",\"frames\":[{\"type\":\"jvm\",\"file\":\"MainActivity.kt\",\"line\":42,"),
    "crash JSON $json",
  )
  expect(json.endsWith("\"bundle\":{\"source\":\"embedded\",\"sha256\":\"$DIGEST\"},\"attributed\":true}"), "crash JSON tail $json")
  val deep = RuntimeException("deep").apply { stackTrace = Array(100) { StackTraceElement("a.B", "c$it", "B.kt", it) } }
  expect(ObserveCrashText.throwable(deep, PACKAGE, ObserveBundle.UNKNOWN).frames.size == 64, "JVM frames are capped")
}

private val anrDump = """
----- pid 1234 at 2026-12-04 12:00:00.000 -----
Cmd line: com.example.nitroui

"Signal Catcher" daemon prio=10 tid=4 Runnable
  at java.lang.Object.wait(Native method)

"main" prio=5 tid=1 Sleeping
  | group="main" sCount=1 ucsCount=0 flags=1 obj=0x72a1d3a8 self=0xb400007
  native: #00 pc 000000000004f4d4  /apex/com.android.runtime/lib64/bionic/libc.so (nanosleep+4)
  at java.lang.Thread.sleep(Native Method)
  at java.lang.Thread.sleep(Thread.java:450)
  - locked <0x0b1> (a java.lang.Object)
  at com.example.nitroui.MainActivity.onCreate(MainActivity.kt:42)

"Binder:1234_1" prio=5 tid=10 Native
  at x.Y.z(Y.java:1)
""".trimIndent()

private fun anrDumps() {
  val frames = ObserveTraces.anrFrames(anrDump, PACKAGE)
  expect(
    frames == listOf(
      ObserveFrame("native", image = "libc.so", offset = 0x4f4d4, symbol = "nanosleep", inApp = false),
      ObserveFrame("jvm", symbol = "java.lang.Thread.sleep", inApp = false),
      ObserveFrame("jvm", file = "Thread.java", line = 450, symbol = "java.lang.Thread.sleep", inApp = false),
      ObserveFrame("jvm", file = "MainActivity.kt", line = 42, symbol = "$PACKAGE.MainActivity.onCreate", inApp = true),
    ),
    "ANR frames $frames",
  )
  expect(ObserveTraces.anrFrames("no threads here", PACKAGE).isEmpty(), "dump without a main thread")
}

/** A tiny protobuf encoder for test input. */
private class Proto {
  private val out = java.io.ByteArrayOutputStream()
  private fun varint(value: Long) {
    var rest = value
    while (rest and 0x7fL.inv() != 0L) {
      out.write(((rest and 0x7f) or 0x80).toInt())
      rest = rest ushr 7
    }
    out.write(rest.toInt())
  }
  fun int(field: Int, value: Long) = apply { varint((field shl 3).toLong()); varint(value) }
  fun fixed64(field: Int) = apply { varint((field shl 3 or 1).toLong()); out.write(ByteArray(8)) }
  fun bytes(field: Int, value: ByteArray) = apply { varint((field shl 3 or 2).toLong()); varint(value.size.toLong()); out.write(value) }
  fun string(field: Int, value: String) = bytes(field, value.toByteArray())
  fun message(field: Int, value: Proto) = bytes(field, value.build())
  fun build(): ByteArray = out.toByteArray()
}

private fun backtraceFrame(relPc: Long, function: String, file: String) =
  Proto().int(1, relPc).int(2, relPc + 0x7000_0000_0000L).int(3, 1).string(4, function).int(5, 4).string(6, file).string(8, "buildid")

private fun tombstoneBytes(): ByteArray {
  val other = Proto().int(1, 99).string(2, "RenderThread").message(4, backtraceFrame(0x10, "poll", "/system/lib64/libc.so"))
  val crashing = Proto().int(1, 1234).string(2, "main").bytes(3, ByteArray(4))
    .message(4, backtraceFrame(0x4f4d4, "crashHere(int)", APP_LIBRARY))
    .message(4, backtraceFrame(0x200, "", "/apex/com.android.runtime/lib64/bionic/libc.so"))
  return Proto()
    .int(1, 3)
    .string(2, "google/sdk_gphone64_arm64/emu64a:15/AE3A/1:user/release-keys")
    .int(5, 1234)
    .int(6, 1234)
    .string(9, "com.example.nitroui")
    .message(10, Proto().int(1, 11).string(2, "SIGSEGV").int(3, 1).string(4, "SEGV_MAPERR").int(8, 1).int(9, 0))
    .string(14, "Check failed for ana@example.com")
    .message(16, Proto().int(1, 99).message(2, other))
    .message(16, Proto().int(1, 1234).message(2, crashing))
    .message(17, Proto().int(1, 0x1000).string(7, "/system/lib64/libc.so"))
    .fixed64(40)
    .string(99, "unknown future field")
    .build()
}

private fun tombstones() {
  val tombstone = ObserveTraces.tombstone(tombstoneBytes(), PACKAGE)
  expect(tombstone.signalName == "SIGSEGV" && tombstone.signalNumber == 11 && tombstone.codeName == "SEGV_MAPERR", "signal $tombstone")
  expect(tombstone.abortMessage == "Check failed for [email]", "abort message is scrubbed")
  expect(
    tombstone.frames == listOf(
      ObserveFrame("native", image = "libapp.so", offset = 0x4f4d4, symbol = "crashHere(int)", inApp = true),
      ObserveFrame("native", image = "libc.so", offset = 0x200, inApp = false),
    ),
    "crashing thread frames ${tombstone.frames}",
  )
  val bytes = tombstoneBytes()
  var survived = true
  for (length in 0 until bytes.size) {
    try {
      ObserveTraces.tombstone(bytes.copyOf(length), PACKAGE)
    } catch (_: Throwable) {
      survived = false
    }
  }
  expect(survived, "truncated tombstones never throw")
  expect(ObserveTraces.tombstone(ByteArray(64) { 0xff.toByte() }, PACKAGE).frames.isEmpty(), "garbage gives no frames")
  val report = ObserveExitReport.report(ObserveExit(1234, 1L, ObserveExitReason.CRASH_NATIVE, bytes), null, PACKAGE)
  expect(report.exceptionType == "SIGSEGV" && report.signal == "SIGSEGV" && report.exceptionCode == "SEGV_MAPERR", "native crash report")
  expect(!report.attributed && report.bundle == ObserveBundle.UNKNOWN, "unattributed native crash")
  val api30 = ObserveExitReport.report(ObserveExit(1234, 1L, ObserveExitReason.CRASH_NATIVE, null), null, PACKAGE)
  expect(api30.exceptionType == "NativeCrash" && api30.frames.isEmpty(), "native crash without a tombstone")
}

private fun uncaughtHandler() {
  val seen = mutableListOf<String>()
  val previous = Thread.UncaughtExceptionHandler { _, error -> seen += "previous:${error.message}" }
  var attempts = 0
  val handler = ObserveUncaughtHandler(previous) {
    attempts += 1
    seen += "record:${it.message}"
    throw IllegalStateException("recording failed")
  }
  handler.uncaughtException(Thread.currentThread(), RuntimeException("one"))
  handler.uncaughtException(Thread.currentThread(), RuntimeException("two"))
  expect(seen == listOf("record:one", "previous:one", "previous:two"), "chained and not re-entered $seen")
  expect(attempts == 1, "records once")
}

private fun sessionRing() {
  val records = (0 until 20).map { index ->
    ObserveSessionRecord(
      ObserveFormat.uuidV7(1_780_000_000_000 + index * 1000L), 100 + index, 1_780_000_000_000 + index * 1000L,
      if (index % 2 == 0) ObserveBundle.of(UPDATE_A, DIGEST) else ObserveBundle.of(null, null), "1.2.3", "45", "15", index == 19,
    )
  }
  val loaded = ObserveSessions.load(ObserveSessions.serialized(records))
  expect(loaded == records.takeLast(16), "ring keeps the last sixteen sessions")
  expect(ObserveSessions.load("garbage".toByteArray()).isEmpty(), "foreign ring ignored")
  expect(ObserveSessions.attribute(loaded, 110, 1_780_000_020_000)?.pid == 110, "by pid")
  expect(ObserveSessions.attribute(loaded, 110, 1_780_000_009_000) == null, "a pid's session must start before the exit")
  expect(ObserveSessions.attribute(loaded, 9999, 1_780_000_030_000) == null, "unknown pid")
  // A process that reloaded its runtime has two sessions; its exit ends the newer one.
  val reloaded = loaded + loaded.last().copy(sessionId = ObserveFormat.uuidV7(1_780_000_040_000), pid = 110, startedAt = 1_780_000_040_000)
  expect(ObserveSessions.attribute(reloaded, 110, 1_780_000_050_000)?.startedAt == 1_780_000_040_000, "the last session of the pid")
  expect(ObserveSessions.attribute(reloaded, 110, 1_780_000_030_000)?.startedAt == 1_780_000_010_000, "the session running at the exit")
  // A reload in the same millisecond: the newer session in ring order ends with the exit, as on iOS.
  val sameMillisecond = reloaded + reloaded.last().copy(sessionId = ObserveFormat.uuidV7(1_780_000_040_001))
  expect(
    ObserveSessions.attribute(sameMillisecond, 110, 1_780_000_050_000)?.sessionId == sameMillisecond.last().sessionId,
    "a tie goes to the newer session",
  )
}

private fun crashTypes(server: FakeServer) = server.events.filter { field(it, "type") == "crash" }.map { field(it, "kind") }

private fun jsErrors(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock, pid = 111)
  client.recordJsError("TypeError", "before selection", "at f (main.hbc:1:1)", false)
  client.bundleSelected(UPDATE_A, DIGEST)
  client.recordJsError("TypeError", "x of ana@example.com", hermesStack, false)
  client.recordJsError("TypeError", "same again", hermesStack, false)
  for (index in 0 until 30) client.recordJsError("RangeError", "n", "at f$index (main.hbc:1:$index)", false)
  val nonFatal = client.queueStats().first - 1
  expect(nonFatal == ObserveClient.MAX_JS_ERRORS, "non-fatal errors are deduplicated and capped ($nonFatal)")
  client.recordJsError("Error", "render failed", hermesStack, true)
  client.recordJsError("Error", "second fatal", hermesStack, true)
  // No waitForWrites: a fatal error is on disk before recordJsError returns.
  val loaded = ObserveQueue.load(File(directory, "queue").readBytes(), clock.now)
  val fatal = loaded.entries.filter { it.json.contains("\"kind\":\"js_fatal\"") }
  expect(fatal.size == 1, "one fatal per session")
  expect(fatal.single().json.contains("\"bundle\":{\"source\":\"ota\",\"updateId\":\"$UPDATE_A\",\"sha256\":\"$DIGEST\"}"), "fatal carries the running bundle")
  val ring = ObserveSessions.load(File(directory, "sessions").readBytes())
  expect(ring.singleOrNull()?.let { it.sessionId == client.sessionId && it.crashed && it.pid == 111 } == true, "ring marks the session crashed $ring")

  clock.now += 60_000
  val next = makeClient(directory, server, clock, pid = 222)
  expect(next.queueStats().first == loaded.entries.size, "the next process loads the crash")
  // Android also reports the same process as a crash; the session already has its fatal crash.
  next.recordExits(listOf(ObserveExit(111, clock.now - 30_000, ObserveExitReason.CRASH, null)))
  expect(next.drain(), "uploads")
  val kinds = crashTypes(server)
  expect(kinds.count { it == "js_fatal" } == 1 && kinds.count { it == "native_crash" } == 0, "no duplicate fatal $kinds")
  expect(server.events.any { it.contains("\"message\":\"x of [email]\"") } && server.events.none { it.contains("ana@") }, "message scrubbed on the device")
  expect(server.events.none { it.contains("before selection") && !it.contains("\"source\":\"unknown\"") }, "errors before selection have an unknown bundle")
}

private fun exits(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val first = makeClient(directory, server, clock, pid = 100)
  first.bundleSelected(UPDATE_A, DIGEST)
  first.waitForWrites()
  val crashedAt = clock.now + 5_000

  clock.now += 60_000
  val second = makeClient(directory, server, clock, pid = 200)
  second.bundleSelected(null, DIGEST)
  second.waitForWrites()
  // First check: only exits the ring can attribute.
  second.recordExits(
    listOf(
      ObserveExit(100, crashedAt, ObserveExitReason.CRASH_NATIVE, tombstoneBytes()),
      ObserveExit(55, crashedAt - 1_000, ObserveExitReason.LOW_MEMORY, null),
    ),
  )
  expect(second.drain(), "uploads exits")
  val native = server.events.filter { field(it, "type") == "crash" }
  expect(native.size == 1, "unattributed exits before the first check are skipped (${native.size})")
  val event = native.single()
  expect(field(event, "sessionId") == first.sessionId && field(event, "at") == ObserveFormat.timestamp(crashedAt), "attributed to the crashed process")
  expect(field(event, "eventId") == ObserveCrashText.exitEventId(100, crashedAt, "crash_native"), "deterministic event id")
  expect(event.contains("\"bundle\":{\"source\":\"ota\",\"updateId\":\"$UPDATE_A\",\"sha256\":\"$DIGEST\"},\"appVersion\":\"1.2.3\",\"buildNumber\":\"45\",\"osVersion\":\"15\",\"attributed\":true"), "crashed release $event")
  expect(event.contains("\"signal\":\"SIGSEGV\"") && event.contains("\"image\":\"libapp.so\""), "tombstone details")
  expect(File(directory, "exits-checked").readText().toLong() >= crashedAt, "check marker")
  // The process ends normally: its emptied queue is on disk before the next one starts. Without this the
  // next process can load the queue as it was before the upload and send its events again.
  second.waitForWrites()

  clock.now += 60_000
  val third = makeClient(directory, server, clock, pid = 300)
  val anrAt = clock.now - 10_000
  third.recordExits(
    listOf(
      ObserveExit(100, crashedAt, ObserveExitReason.CRASH_NATIVE, tombstoneBytes()),
      ObserveExit(200, anrAt, ObserveExitReason.ANR, anrDump.toByteArray()),
      ObserveExit(777, anrAt + 1, ObserveExitReason.LOW_MEMORY, null),
    ),
  )
  server.bodies.clear()
  expect(third.drain(), "uploads later exits")
  val later = server.events
  expect(later.map { field(it, "kind") } == listOf("anr", "low_memory"), "already checked exits are not repeated ${later.map { field(it, "kind") }}")
  expect(field(later[0], "sessionId") == second.sessionId && later[0].contains("\"source\":\"embedded\""), "ANR attributed by pid")
  expect(field(later[1], "sessionId") == third.sessionId && later[1].contains("\"attributed\":false"), "unattributed exit after the first check")
  val ring = ObserveSessions.load(File(directory, "sessions").readBytes())
  expect(ring.filter { it.crashed }.map { it.pid } == listOf(100, 200), "fatal exits mark their sessions $ring")
}

private fun reloadStartsSession(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock, pid = 410)
  client.recordOtaNotice("rejected", UPDATE_B, "invalid-bundle")
  client.bundleSelected(UPDATE_A, DIGEST)
  val first = client.sessionId
  client.recordJsError("TypeError", "in A", "at f (main.hbc:1:5)", true)
  clock.now += 5_000
  // NitroOTA's "Restart now" reloads the runtime in this process with update B.
  client.bundleSelected(UPDATE_B, "cd".repeat(32))
  val second = client.sessionId
  expect(second != first, "an in-process reload starts a new session")
  client.recordJsError("TypeError", "in A", "at f (main.hbc:1:5)", false)
  client.recordJsError("RangeError", "in B", "at g (main.hbc:1:9)", true)
  expect(client.drain(), "uploads")
  val events = server.events
  val sessions = events.filter { field(it, "type") == "session_started" }
  expect(sessions.map { field(it, "sessionId") } == listOf(first, second), "one session_started per runtime ${sessions.size}")
  expect(sessions.last().contains("\"updateId\":\"$UPDATE_B\""), "the new session runs B")
  // The process writes its emptied queue and its ring before the next one starts.
  client.waitForWrites()
  expect(events.count { field(it, "type") == "launch_fallback" } == 1, "selection fallbacks belong to the first launch only")
  val crashes = events.filter { field(it, "type") == "crash" }
  expect(crashes.map { field(it, "kind") to field(it, "sessionId") } == listOf("js_fatal" to first, "js_error" to second, "js_fatal" to second), "each session gets its own fatal and error budget ${crashes.map { field(it, "kind") }}")
  expect(crashes.drop(1).all { it.contains("\"updateId\":\"$UPDATE_B\"") }, "crashes after the reload carry B")
  val ring = ObserveSessions.load(File(directory, "sessions").readBytes())
  expect(ring.map { it.sessionId to it.crashed } == listOf(first to true, second to true), "both sessions in the ring $ring")

  clock.now += 60_000
  val next = makeClient(directory, server, clock, pid = 411)
  next.bundleSelected(UPDATE_B, "cd".repeat(32))
  next.recordExits(emptyList())
  // The process later died natively; the exit belongs to the reloaded session, which already has its fatal crash.
  val before = server.events.size
  next.recordExits(listOf(ObserveExit(410, clock.now - 1_000, ObserveExitReason.CRASH_NATIVE, null)))
  expect(next.drain(), "uploads")
  expect(server.events.drop(before).none { field(it, "type") == "crash" }, "no second fatal for the reloaded session")
}

private fun crashBatches(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock, pid = 420)
  client.bundleSelected(UPDATE_A, DIGEST)
  for (index in 0 until 12) client.recordJsError("TypeError", "e$index", "at f$index (main.hbc:1:$index)", false)
  client.recordJsError("Error", "fatal", "at render (main.hbc:1:99)", true)
  client.recordOtaNotice("ready", UPDATE_A, null)
  expect(client.drain(), "uploads everything")
  val perBatch = server.bodies.map { body -> events(body).count { field(it, "type") == "crash" } }
  expect(perBatch.size == 2 && perBatch.all { it <= ObserveUploadPolicy.MAX_BATCH_CRASHES }, "at most ten crashes per batch $perBatch")
  expect(events(server.bodies.first()).any { field(it, "type") == "ota_ready" }, "other events are not held back by the crash cap")
  val kinds = crashTypes(server)
  expect(kinds.size == 13 && kinds.last() == "js_fatal", "the fatal crash past the tenth goes in the next batch $kinds")
  val queue = ObserveQueue()
  for (index in 0 until 15) queue.append(entry(if (index % 3 == 0) ObserveEventType.OTA_READY else ObserveEventType.CRASH, clock.now + index), clock.now)
  val batch = queue.batch(50, 1_000_000, 0, maxCrashes = 4)
  expect(batch.count { it.type == ObserveEventType.CRASH } == 4 && batch.count { it.type == ObserveEventType.OTA_READY } == 5, "queue crash cap ${batch.map { it.type }}")
}

private fun jvmCrashBeforeSelection(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val earlier = makeClient(directory, server, clock, pid = 430)
  earlier.bundleSelected(null, DIGEST)
  earlier.recordExits(emptyList())
  // That process ended long ago: its background writes never overlap the next process's.
  earlier.waitForWrites()
  clock.now += 60_000
  val crashing = makeClient(directory, server, clock, pid = 431)
  // MainActivity.onCreate throws before the first layout selects a bundle.
  crashing.recordJvmCrash(IllegalStateException("onCreate failed"))
  clock.now += 60_000
  val next = makeClient(directory, server, clock, pid = 432)
  next.bundleSelected(null, DIGEST)
  next.recordExits(listOf(ObserveExit(431, clock.now - 59_000, ObserveExitReason.CRASH, null)))
  expect(next.drain(), "uploads")
  val crashes = server.events.filter { field(it, "type") == "crash" }
  expect(crashes.size == 1 && field(crashes.single(), "sessionId") == crashing.sessionId, "one crash for one JVM crash ${crashes.size}")
  expect(crashes.single().contains("\"bundle\":{\"source\":\"unknown\"}"), "before selection the bundle is unknown")
}

private fun exitsUploadOnTheirOwn(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val first = makeClient(directory, server, clock, pid = 440)
  first.bundleSelected(null, DIGEST)
  first.waitForWrites()
  clock.now += 60_000
  val second = makeClient(directory, server, clock, pid = 441, scheduling = true)
  // The exits arrive after the upload that followed selection has already emptied the queue.
  second.recordExits(listOf(ObserveExit(440, clock.now - 1_000, ObserveExitReason.ANR, anrDump.toByteArray())))
  val deadline = System.currentTimeMillis() + 10_000
  while (server.events.none { field(it, "kind") == "anr" } && System.currentTimeMillis() < deadline) Thread.sleep(100)
  expect(server.events.any { field(it, "kind") == "anr" }, "recorded exits schedule their own upload")
}

private fun crashConsent(directory: File) {
  val server = FakeServer()
  val clock = Clock()
  val client = makeClient(directory, server, clock, requireConsent = true, pid = 5)
  client.bundleSelected(UPDATE_A, DIGEST)
  client.recordJsError("Error", "x", "", true)
  client.recordJvmCrash(RuntimeException("x"))
  client.recordExits(listOf(ObserveExit(4, clock.now, ObserveExitReason.ANR, null)))
  client.waitForWrites()
  expect(client.queueStats().first == 0 && !directory.exists(), "no crash data or files without consent")
  client.setConsent(true)
  client.recordExits(emptyList())
  client.recordJvmCrash(RuntimeException("x"))
  client.waitForWrites()
  expect(files(directory) == listOf("consent", "exits-checked", "queue", "sessions"), "crash files ${files(directory)}")
  client.setConsent(false)
  client.waitForWrites()
  expect(files(directory) == listOf("consent"), "withdrawal deletes the ring and the exit marker ${files(directory)}")
}

/** One report of each kind this module produces, for the contract check of the sample envelope. */
private fun sampleCrashes(sessionId: String, now: Long): List<ObserveCrashReport> {
  val session = ObserveSessionRecord(sessionId, 1234, now - 120_000, ObserveBundle.of(UPDATE_A, DIGEST), "1.2.2", "44", "14")
  val error = LabException("boom 1234567").apply {
    stackTrace = arrayOf(StackTraceElement("$PACKAGE.MainActivity", "onCreate", "MainActivity.kt", 42))
  }
  return listOf(
    ObserveCrashText.jsError(true, "TypeError", "x is undefined", hermesStack, ObserveBundle.of(UPDATE_A, DIGEST)),
    ObserveCrashText.jsError(false, "my error", "", hermesStack, ObserveBundle.UNKNOWN),
    ObserveCrashText.launchError("Error: launch\n$hermesStack", ObserveBundle.of(null, DIGEST)),
    ObserveCrashText.throwable(error, PACKAGE, ObserveBundle.of(null, null)),
    ObserveExitReport.report(ObserveExit(1234, now, ObserveExitReason.CRASH_NATIVE, tombstoneBytes()), session, PACKAGE),
    ObserveExitReport.report(ObserveExit(1234, now, ObserveExitReason.CRASH, null), session, PACKAGE),
    ObserveExitReport.report(ObserveExit(1234, now, ObserveExitReason.ANR, anrDump.toByteArray()), session, PACKAGE),
    ObserveExitReport.report(ObserveExit(9, now, ObserveExitReason.LOW_MEMORY, null), null, PACKAGE),
  )
}
