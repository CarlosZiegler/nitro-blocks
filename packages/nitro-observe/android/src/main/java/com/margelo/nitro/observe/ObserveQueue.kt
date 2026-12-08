package com.margelo.nitro.observe

/** One queued event: its encoded JSON plus the fields eviction and removal need. */
internal data class ObserveQueueEntry(val eventId: String, val type: ObserveEventType, val at: Long, val json: String) {
  /** One line of the queue file: `<at>\t<type>\t<eventId>\t<json>\n`. */
  val line: String get() = "$at\t${type.wire}\t$eventId\t$json\n"
  val bytes: Int get() = line.toByteArray(Charsets.UTF_8).size

  companion object {
    fun of(event: ObserveEvent) = ObserveQueueEntry(event.eventId, event.type, event.at, event.json)
  }
}

/** The durable event queue, capped by age and size. Not thread-safe; the client serializes access. */
internal class ObserveQueue(val byteLimit: Int = MAX_BYTES) {
  private val items = mutableListOf<ObserveQueueEntry>()
  val entries: List<ObserveQueueEntry> get() = items
  var bytes = 0
    private set
  val isEmpty: Boolean get() = items.isEmpty()

  fun append(entry: ObserveQueueEntry, now: Long) {
    if (items.any { it.eventId == entry.eventId }) return
    items.add(entry)
    bytes += entry.bytes
    prune(now)
  }

  /**
   * Drops events older than seven days, then evicts the oldest event of the lowest priority until
   * the queue fits its byte cap.
   */
  fun prune(now: Long) {
    val cutoff = now - MAX_AGE_MS
    if (items.any { it.at < cutoff }) {
      items.removeAll { it.at < cutoff }
      bytes = items.sumOf { it.bytes }
    }
    while (bytes > byteLimit) {
      val lowest = items.minOfOrNull { it.type.priority } ?: break
      val victim = items.withIndex().filter { it.value.type.priority == lowest }.minBy { it.value.at }.index
      bytes -= items.removeAt(victim).bytes
    }
  }

  fun remove(ids: Set<String>) {
    if (ids.isEmpty()) return
    items.removeAll { it.eventId in ids }
    bytes = items.sumOf { it.bytes }
  }

  fun removeAll() {
    items.clear()
    bytes = 0
  }

  /**
   * The oldest events, in queue order, that fit `maxEvents` and `maxBytes` of envelope JSON, with at
   * most `maxCrashes` crash events: the Cloud rejects the crashes past its per-batch limit while still
   * accepting the batch, so the later crashes wait for the next batch instead. `overhead` is the size
   * of the envelope with an empty event array.
   */
  fun batch(
    maxEvents: Int, maxBytes: Int, overhead: Int, maxCrashes: Int = ObserveUploadPolicy.MAX_BATCH_CRASHES,
  ): List<ObserveQueueEntry> {
    val result = mutableListOf<ObserveQueueEntry>()
    var total = overhead
    var crashes = 0
    for (entry in items) {
      if (result.size >= maxEvents) break
      if (entry.type == ObserveEventType.CRASH && crashes >= maxCrashes) continue
      val size = entry.json.toByteArray(Charsets.UTF_8).size + if (result.isEmpty()) 0 else 1
      if (total + size > maxBytes) {
        // An event that can never fit is left to age out rather than block the queue.
        if (result.isEmpty()) continue
        break
      }
      result.add(entry)
      total += size
      if (entry.type == ObserveEventType.CRASH) crashes += 1
    }
    return result
  }

  fun serialized(): ByteArray {
    val text = StringBuilder(HEADER)
    for (entry in items) text.append(entry.line)
    return text.toString().toByteArray(Charsets.UTF_8)
  }

  companion object {
    const val HEADER = "nitro-observe-queue 1\n"
    const val MAX_BYTES = 1024 * 1024
    const val MAX_AGE_MS = 7L * 24 * 60 * 60 * 1000

    /** Reads a queue file. Malformed lines and a foreign header are ignored. */
    fun load(data: ByteArray, now: Long, byteLimit: Int = MAX_BYTES): ObserveQueue {
      val queue = ObserveQueue(byteLimit)
      val text = String(data, Charsets.UTF_8)
      if (!text.startsWith(HEADER)) return queue
      val seen = mutableSetOf<String>()
      for (line in text.substring(HEADER.length).split('\n')) {
        if (line.isEmpty()) continue
        val parts = line.split('\t', limit = 4)
        if (parts.size != 4) continue
        val at = parts[0].toLongOrNull() ?: continue
        val type = ObserveEventType.fromWire(parts[1]) ?: continue
        val json = parts[3]
        if (!ObserveFormat.isUUIDv7(parts[2]) || !json.startsWith("{") || !json.endsWith("}")) continue
        if (!seen.add(parts[2])) continue
        val entry = ObserveQueueEntry(parts[2], type, at, json)
        queue.items.add(entry)
        queue.bytes += entry.bytes
      }
      queue.prune(now)
      return queue
    }
  }
}
