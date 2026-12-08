package com.margelo.nitro.uikit

import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

// Platform-free pieces of playback analysis, mirroring `EffectAudioModel.swift`: the spectrum
// analyzer, the playback state machine, the queue that holds analysis frames until the speaker
// reaches them, the timeline that times them against the track, and the channel bookkeeping.
// `test/android/EffectAudioModelTest.kt` compiles this file alone.

/** One analyzed frame of playback audio: overall level plus four perceptual frequency bands. */
internal data class AudioAnalysisSample(
  val level: Double = 0.0,
  val low: Double = 0.0,
  val lowMid: Double = 0.0,
  val highMid: Double = 0.0,
  val high: Double = 0.0,
) {
  companion object {
    val SILENT = AudioAnalysisSample()
  }
}

/**
 * 1024-point Hann-windowed radix-2 FFT analyzer with 50% overlap (a frame every 512 samples).
 * Buffers are allocated once, so feeding it performs no per-frame array allocation.
 */
internal class AudioSpectrumAnalyzer {
  private val n = FFT_SIZE
  private val halfN = FFT_SIZE / 2
  private val window = FloatArray(n) { i -> (0.5 * (1.0 - cos(2.0 * PI * i / (n - 1)))).toFloat() }
  private val re = FloatArray(n)
  private val im = FloatArray(n)
  private val ring = FloatArray(n)
  private var ringFill = 0

  fun reset() {
    ringFill = 0
    ring.fill(0f)
  }

  /**
   * Feeds mono samples in [-1, 1] whose first sample sits at [startFrame] on the playback timeline.
   * [emit] receives every completed frame with the timeline frame at its window center.
   */
  inline fun push(
    samples: FloatArray,
    count: Int,
    sampleRate: Int,
    startFrame: Long,
    emit: (Long, AudioAnalysisSample) -> Unit,
  ) {
    if (count <= 0 || sampleRate <= 0) return
    var offset = 0
    while (offset < count) {
      val take = fill(samples, offset, count - offset)
      offset += take
      if (full()) emit(startFrame + offset - HALF, analyzeAndShift(sampleRate))
    }
  }

  @PublishedApi internal fun fill(samples: FloatArray, offset: Int, remaining: Int): Int {
    val take = min(remaining, n - ringFill)
    System.arraycopy(samples, offset, ring, ringFill, take)
    ringFill += take
    return take
  }

  @PublishedApi internal fun full(): Boolean = ringFill >= n

  @PublishedApi internal fun analyzeAndShift(sampleRate: Int): AudioAnalysisSample {
    val sample = analyzeRing(sampleRate)
    System.arraycopy(ring, halfN, ring, 0, halfN)
    ringFill = halfN
    return sample
  }

  private fun analyzeRing(sampleRate: Int): AudioAnalysisSample {
    var sumSquares = 0.0
    for (i in 0 until n) {
      val s = ring[i]
      sumSquares += s * s
      re[i] = s * window[i]
      im[i] = 0f
    }
    val rms = sqrt(sumSquares / n).toFloat()
    fftInPlace()
    val norm = n * 0.25f
    val binHz = sampleRate.toFloat() / n
    return AudioAnalysisSample(
      level = normalizeDb(rms, -46.0, -8.0).pow(0.85),
      low = normalizeDb(bandRms(60f, 260f, binHz, norm), -50.0, -14.0),
      lowMid = normalizeDb(bandRms(260f, 900f, binHz, norm), -48.0, -12.0),
      highMid = normalizeDb(bandRms(900f, 2800f, binHz, norm), -54.0, -18.0),
      high = normalizeDb(bandRms(2800f, 9000f, binHz, norm), -60.0, -24.0),
    )
  }

  private fun bandRms(fromHz: Float, toHz: Float, binHz: Float, norm: Float): Float {
    val start = max(1, floor((fromHz / binHz).toDouble()).toInt())
    val end = min(halfN - 1, ceil((toHz / binHz).toDouble()).toInt())
    if (start > end) return 0f
    var energy = 0.0
    for (k in start..end) {
      val r = re[k] / norm
      val m = im[k] / norm
      energy += r * r + m * m
    }
    return sqrt(energy / (end - start + 1)).toFloat()
  }

  private fun normalizeDb(magnitude: Float, floorDb: Double, ceilingDb: Double): Double {
    val db = 20.0 * log10(max(magnitude.toDouble(), 1e-6))
    return ((db - floorDb) / max(ceilingDb - floorDb, 1.0)).coerceIn(0.0, 1.0)
  }

  private fun fftInPlace() {
    var j = 0
    for (i in 1 until n) {
      var bit = n shr 1
      while ((j and bit) != 0) {
        j = j xor bit
        bit = bit shr 1
      }
      j = j xor bit
      if (i < j) {
        val tr = re[i]; re[i] = re[j]; re[j] = tr
        val ti = im[i]; im[i] = im[j]; im[j] = ti
      }
    }
    var len = 2
    while (len <= n) {
      val half = len shr 1
      val ang = -2.0 * PI / len
      val wLenRe = cos(ang).toFloat()
      val wLenIm = sin(ang).toFloat()
      var i = 0
      while (i < n) {
        var wRe = 1f
        var wIm = 0f
        for (k in 0 until half) {
          val uRe = re[i + k]
          val uIm = im[i + k]
          val vRe = re[i + k + half] * wRe - im[i + k + half] * wIm
          val vIm = re[i + k + half] * wIm + im[i + k + half] * wRe
          re[i + k] = uRe + vRe
          im[i + k] = uIm + vIm
          re[i + k + half] = uRe - vRe
          im[i + k + half] = uIm - vIm
          val nextWRe = wRe * wLenRe - wIm * wLenIm
          wIm = wRe * wLenIm + wIm * wLenRe
          wRe = nextWRe
        }
        i += len
      }
      len = len shl 1
    }
  }

  companion object {
    const val FFT_SIZE = 1024
    const val HALF = FFT_SIZE / 2
  }
}

/**
 * Analysis frames waiting for the speaker. Decoding runs ahead of what is audible, so each frame is
 * keyed by its position on the playback timeline and released only once playback reaches it.
 * Not thread-safe; the session guards it.
 */
internal class PlayedSampleQueue(capacity: Int = 512) {
  private val frames = LongArray(capacity)
  private val samples = arrayOfNulls<AudioAnalysisSample>(capacity)
  private var start = 0
  var count = 0
    private set

  /** Appends a frame. When full, the oldest frame is dropped. */
  fun push(frame: Long, sample: AudioAnalysisSample) {
    val capacity = frames.size
    if (count == capacity) {
      start = (start + 1) % capacity
      count--
    }
    val index = (start + count) % capacity
    frames[index] = frame
    samples[index] = sample
    count++
  }

  /** Removes every frame at or before [playedFrame] and returns the latest of them. */
  fun take(playedFrame: Long): AudioAnalysisSample? {
    var latest: AudioAnalysisSample? = null
    while (count > 0 && frames[start] <= playedFrame) {
      latest = samples[start]
      samples[start] = null
      start = (start + 1) % frames.size
      count--
    }
    return latest
  }

  fun clear() {
    samples.fill(null)
    start = 0
    count = 0
  }
}

/** What a playback channel is doing, as reported to JavaScript (`VoiceAudioState`). */
internal enum class AudioPlaybackPhase(val wire: String) {
  IDLE("idle"),
  LOADING("loading"),
  PLAYING("playing"),
  PAUSED("paused"),
  INTERRUPTED("interrupted"),
  ENDED("ended"),
  FAILED("failed"),
}

/**
 * The playback decision for one channel, identical to `AudioPlaybackControl` in Swift.
 *
 * - The app asks to play ([wanted]); output runs only while nothing holds it.
 * - A system interruption (call, transient focus loss) holds playback and releases it when the
 *   system gives focus back.
 * - Losing the output (headphones unplugged, permanent focus loss) or an interruption that ends
 *   without permission to resume latches the hold until the app asks again, that is, `playing`
 *   goes false and back to true.
 * - The end of a clip that does not loop, and a failure, also wait for the app to ask again.
 */
internal class AudioPlaybackControl {
  enum class Hold { NONE, TRANSIENT, LATCHED }

  var wanted = false
    private set
  var hold = Hold.NONE
    private set
  var ended = false
    private set
  var failed = false
    private set
  var started = false
    private set
  /** The source is being resolved, downloaded or decoded. */
  var loading = false
  /** Audio is reaching the output. */
  var running = false
    private set

  val shouldRun: Boolean
    get() = wanted && hold == Hold.NONE && !ended && !failed

  /** [restart] is true when a subscriber's `playing` went from false to true. */
  fun request(wanted: Boolean, restart: Boolean) {
    if (restart) {
      hold = Hold.NONE
      ended = false
      failed = false
    }
    this.wanted = wanted
  }

  fun interruptionBegan() {
    if (hold == Hold.NONE) hold = Hold.TRANSIENT
  }

  fun interruptionEnded(shouldResume: Boolean) {
    if (hold == Hold.TRANSIENT) hold = if (shouldResume) Hold.NONE else Hold.LATCHED
  }

  fun outputLost() {
    hold = Hold.LATCHED
  }

  fun setRunning(value: Boolean) {
    running = value
    if (value) {
      started = true
      loading = false
    }
  }

  fun finished() {
    ended = true
    running = false
  }

  fun fail() {
    failed = true
    running = false
    loading = false
  }

  val phase: AudioPlaybackPhase
    get() = when {
      failed -> AudioPlaybackPhase.FAILED
      ended -> AudioPlaybackPhase.ENDED
      hold != Hold.NONE -> AudioPlaybackPhase.INTERRUPTED
      !wanted -> if (started) AudioPlaybackPhase.PAUSED else AudioPlaybackPhase.IDLE
      running -> AudioPlaybackPhase.PLAYING
      else -> AudioPlaybackPhase.LOADING
    }
}

/** A playback stream that subscribers share by channel. */
internal interface AudioChannelSession {
  val source: String
  /** Stops the current source and starts over with another one. Subscribers stay attached. */
  fun replaceSource(source: String)
  /** [loop] null keeps the current setting. */
  fun apply(loop: Boolean?, wanted: Boolean, restart: Boolean)
  fun shutdown()
}

/**
 * Subscriber and channel bookkeeping. Effects without a channel get their own stream; effects on
 * one channel share a stream.
 *
 * Source switching on a shared channel: when a subscriber joins with, or changes to, a source that
 * differs from the channel's, the channel switches and every subscriber follows the new source. A
 * subscriber that re-applies the source it already declared never switches the channel back.
 * Not thread-safe; callers stay on one thread.
 */
internal class AudioChannelRegistry<S : AudioChannelSession>(private val makeSession: (String) -> S) {
  private data class Subscriber(val key: String, val source: String, val requested: Boolean, val visible: Boolean)

  private val subscribers = HashMap<Int, Subscriber>()
  private val sessions = HashMap<String, S>()

  val sessionCount: Int
    get() = sessions.size

  val allSessions: Collection<S>
    get() = sessions.values

  fun update(
    id: Int,
    mode: String,
    source: String,
    requested: Boolean,
    visible: Boolean,
    loop: Boolean,
    channel: String,
  ) {
    val trimmed = source.trim()
    if (mode != "playback" || trimmed.isEmpty()) {
      detach(id)
      return
    }
    val trimmedChannel = channel.trim()
    val key = if (trimmedChannel.isEmpty()) "view:$id" else "channel:$trimmedChannel"
    var previous = subscribers[id]
    if (previous != null && previous.key != key) {
      detach(id)
      previous = null
    }
    val existing = sessions[key]
    if (existing == null) {
      sessions[key] = makeSession(trimmed)
    } else if (existing.source != trimmed && previous?.source != trimmed) {
      existing.replaceSource(trimmed)
    }
    val restart = requested && previous?.requested == false
    subscribers[id] = Subscriber(key, trimmed, requested, visible)
    sessions[key]?.apply(loop, wants(key), restart)
  }

  fun detach(id: Int) {
    val subscriber = subscribers.remove(id) ?: return
    val session = sessions[subscriber.key] ?: return
    if (subscribers.values.any { it.key == subscriber.key }) {
      session.apply(null, wants(subscriber.key), false)
    } else {
      sessions.remove(subscriber.key)
      session.shutdown()
    }
  }

  fun session(id: Int): S? = subscribers[id]?.let { sessions[it.key] }

  fun subscriberIds(session: S): List<Int> =
    subscribers.filter { (_, subscriber) -> sessions[subscriber.key] === session }.keys.sorted()

  private fun wants(key: String): Boolean = subscribers.values.any { it.key == key && it.requested && it.visible }
}

/**
 * Analysis frames and the track they are timed against, shared between decoding workers and the
 * main thread (which draws). A frame is released only when [presentedFrame] reports that the track
 * has played it, so the effect follows what is audible. Thread-safe.
 *
 * Each worker holds a generation token from [begin], taken under the session lock in the same
 * critical section that cancels the previous worker. A source switch starts the next worker before
 * the previous one has finished, so the previous worker can still reach [attach], [push] or
 * [detach] late (even open its track after the next worker attached). Its token is no longer
 * current, so every one of those calls is rejected and the next worker keeps the timeline.
 */
internal class PlaybackTimeline<T : Any>(private val presentedFrame: (T, Int) -> Long?) {
  private val lock = Object()
  private val pending = PlayedSampleQueue()
  private var generation = 0L
  private var track: T? = null
  private var rate = 44100
  private var last = AudioAnalysisSample.SILENT

  /** Makes every earlier token obsolete, drops what was attached and returns the new current token. */
  fun begin(): Long = synchronized(lock) {
    resetLocked()
    generation
  }

  /** Makes every token obsolete and drops what was attached (worker retired or session shut down). */
  fun clear() {
    synchronized(lock) { resetLocked() }
  }

  /**
   * Makes [track] the one analysis follows if [generation] is current. False for an obsolete
   * worker, which must not take the timeline back from its successor.
   */
  fun attach(generation: Long, track: T, sampleRate: Int): Boolean = synchronized(lock) {
    if (generation != this.generation) return@synchronized false
    this.track = track
    rate = sampleRate
    pending.clear()
    last = AudioAnalysisSample.SILENT
    true
  }

  /** Detaches the track attached under [generation]; a no-op for an obsolete generation. */
  fun detach(generation: Long) {
    synchronized(lock) {
      if (generation != this.generation) return
      track = null
      pending.clear()
      last = AudioAnalysisSample.SILENT
    }
  }

  /** Queues a frame analyzed under [generation]; dropped unless it is current and has a track. */
  fun push(generation: Long, frame: Long, sample: AudioAnalysisSample) {
    synchronized(lock) {
      if (generation == this.generation && track != null) pending.push(frame, sample)
    }
  }

  /** The analysis frame for what is audible now; silence unless [playing]. Main thread. */
  fun sample(playing: Boolean): AudioAnalysisSample = synchronized(lock) {
    if (!playing) {
      last = AudioAnalysisSample.SILENT
      return@synchronized last
    }
    val track = track ?: return@synchronized last
    val played = presentedFrame(track, rate) ?: return@synchronized last
    pending.take(played)?.let { last = it }
    last
  }

  private fun resetLocked() {
    generation += 1
    track = null
    pending.clear()
    last = AudioAnalysisSample.SILENT
  }
}
