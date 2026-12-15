package com.margelo.nitro.uikit

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTimestamp
import android.media.AudioTrack
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicInteger

private const val TAG = "NitroUIEffectAudio"

private class PlaybackCancelled : RuntimeException()

/**
 * Plays one source with `MediaExtractor` + `MediaCodec` -> `AudioTrack` (no `RECORD_AUDIO`) and
 * analyzes the PCM it writes.
 *
 * Analysis frames are keyed by their position in the track and released only when the track's
 * presented position reaches them, so the effect follows what is audible rather than what was
 * decoded. Writes loop until every byte is accepted, and the end of a clip waits for the track to
 * play its last frame before the track is released.
 *
 * Threads: the hub calls in on the main thread; one worker thread decodes and writes. [control]
 * and the worker handle are guarded by [lock]. [timeline] is thread-safe and owned by one worker
 * at a time: each worker gets its generation from [PlaybackTimeline.begin] under [lock], and
 * retiring a worker invalidates its generation in the same critical section. A source switch starts
 * the next worker without waiting for the cancelled one, whose late attach, frames and cleanup
 * carry an obsolete generation and are ignored. Audio focus and the noisy receiver live on the main
 * thread.
 */
private class AndroidPlaybackSession(
  private val appContext: Context,
  initialSource: String,
) : AudioChannelSession {
  @Volatile override var source: String = initialSource
    private set

  /** Main thread. Receives every phase change. */
  var onPhaseChange: ((AudioPlaybackPhase) -> Unit)? = null

  private val main = Handler(Looper.getMainLooper())
  private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val attributes = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_MEDIA)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

  private val lock = Object()
  private var control = AudioPlaybackControl()
  private var loop = false
  private var closed = false
  private var worker: Worker? = null
  private var focusGranted = false
  private var reported = AudioPlaybackPhase.IDLE
  private var focusShouldRun = false

  @Volatile var phase = AudioPlaybackPhase.IDLE
    private set

  /** Only touched by [presentedFrame], which [timeline] calls under its lock. */
  private val timestamp = AudioTimestamp()
  private val timeline = PlaybackTimeline<AudioTrack>(::presentedFrame)

  // Main thread.
  private var noisyRegistered = false
  private val noisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) outputBecameNoisy()
    }
  }
  private val focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
    .setAudioAttributes(attributes)
    .setWillPauseWhenDucked(true)
    .setOnAudioFocusChangeListener({ change -> focusChanged(change) }, main)
    .build()

  // Main-thread API.

  /** Headphones unplugged or a Bluetooth device gone: never move speech to the speaker unasked. */
  fun outputBecameNoisy() {
    synchronized(lock) {
      if (closed) return
      control.outputLost()
      changedLocked()
    }
    pauseTrackNow()
  }

  /** Debug builds: replays a system audio event (see [EffectAudioHub.installDebugEvents]). */
  fun debugEvent(event: String) {
    when (event) {
      "noisy" -> outputBecameNoisy()
      "focus-loss-transient" -> focusChanged(AudioManager.AUDIOFOCUS_LOSS_TRANSIENT)
      "focus-loss" -> focusChanged(AudioManager.AUDIOFOCUS_LOSS)
      "focus-gain" -> focusChanged(AudioManager.AUDIOFOCUS_GAIN)
    }
  }

  override fun replaceSource(source: String) {
    synchronized(lock) {
      if (closed) return
      this.source = source
      retireWorkerLocked()
      val wanted = control.wanted
      control = AudioPlaybackControl().also { it.request(wanted, false) }
      ensureWorkerLocked()
      changedLocked()
    }
    syncFocus()
  }

  override fun apply(loop: Boolean?, wanted: Boolean, restart: Boolean) {
    val runnable = synchronized(lock) {
      if (closed) return
      if (loop != null) this.loop = loop
      control.request(wanted, restart)
      ensureWorkerLocked()
      changedLocked()
      control.shouldRun
    }
    syncFocus()
    if (!runnable) pauseTrackNow()
  }

  override fun shutdown() {
    synchronized(lock) {
      closed = true
      retireWorkerLocked()
      phase = AudioPlaybackPhase.IDLE
      lock.notifyAll()
    }
    releaseFocus()
  }

  /** The analysis frame for what is audible now. Main thread, once per drawn frame. */
  fun sample(): AudioAnalysisSample = timeline.sample(playing = phase == AudioPlaybackPhase.PLAYING)

  /** The frame now leaving the speaker: the track timestamp, extrapolated, or the head position. */
  private fun presentedFrame(track: AudioTrack, sampleRate: Int): Long? = runCatching {
    if (track.getTimestamp(timestamp)) {
      val elapsed = (System.nanoTime() - timestamp.nanoTime).coerceIn(0L, 100_000_000L)
      timestamp.framePosition + elapsed * sampleRate / 1_000_000_000L
    } else {
      track.playbackHeadPosition.toLong() and 0xFFFFFFFFL
    }
  }.getOrNull()

  // State, called with `lock` held.

  private fun runnableLocked(): Boolean = control.shouldRun && focusGranted && !closed

  private fun ensureWorkerLocked() {
    if (worker == null && control.shouldRun && !closed) {
      worker = Worker(source, timeline.begin()).also { it.start() }
    }
  }

  /**
   * Cancels the worker and invalidates its [timeline] generation in one critical section, so
   * nothing it does after this (even opening a track) can take the timeline from its successor.
   */
  private fun retireWorkerLocked() {
    worker?.cancel()
    worker = null
    timeline.clear()
  }

  private fun changedLocked() {
    val next = control.phase
    phase = next
    lock.notifyAll()
    if (next != reported) {
      reported = next
      Log.i(TAG, "Effect audio phase ${next.wire}")
      main.post { onPhaseChange?.invoke(next) }
    }
    if (control.shouldRun != focusShouldRun) {
      focusShouldRun = control.shouldRun
      main.post { syncFocus() }
    }
  }

  // Audio focus and output, main thread.

  private fun syncFocus() {
    val shouldRun: Boolean
    val transient: Boolean
    val granted: Boolean
    synchronized(lock) {
      if (closed) return
      shouldRun = control.shouldRun
      transient = control.hold == AudioPlaybackControl.Hold.TRANSIENT
      granted = focusGranted
    }
    if (shouldRun && !granted) {
      val result = audioManager.requestAudioFocus(focusRequest)
      synchronized(lock) {
        if (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
          focusGranted = true
        } else {
          // Another app (a call) holds focus: wait for the app to ask again.
          control.outputLost()
        }
        changedLocked()
      }
      if (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) registerNoisy()
    } else if (!shouldRun && granted && !transient) {
      // Keep focus through a transient loss so the system can hand it back.
      releaseFocus()
    }
  }

  private fun focusChanged(change: Int) {
    when (change) {
      AudioManager.AUDIOFOCUS_GAIN -> synchronized(lock) {
        focusGranted = true
        control.interruptionEnded(shouldResume = true)
        changedLocked()
      }
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
        // Speech is paused rather than ducked (`setWillPauseWhenDucked`).
        synchronized(lock) {
          if (control.wanted) control.interruptionBegan()
          changedLocked()
        }
        pauseTrackNow()
      }
      AudioManager.AUDIOFOCUS_LOSS -> {
        synchronized(lock) {
          if (control.wanted) control.outputLost()
          changedLocked()
        }
        releaseFocus()
        pauseTrackNow()
      }
    }
  }

  private fun releaseFocus() {
    val held = synchronized(lock) {
      val was = focusGranted
      focusGranted = false
      was
    }
    if (held) audioManager.abandonAudioFocusRequest(focusRequest)
    if (noisyRegistered) {
      runCatching { appContext.unregisterReceiver(noisyReceiver) }
      noisyRegistered = false
    }
  }

  private fun registerNoisy() {
    if (noisyRegistered) return
    ContextCompat.registerReceiver(
      appContext,
      noisyReceiver,
      IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
      ContextCompat.RECEIVER_NOT_EXPORTED,
    )
    noisyRegistered = true
  }

  /** Silences the track at once; the worker notices on its next write and waits. */
  private fun pauseTrackNow() {
    val track = synchronized(lock) { worker?.track }
    if (track != null) runCatching { track.pause() }
  }

  /**
   * Decodes and plays [source] until cancelled. Keeps a downloaded copy for replays and deletes it
   * on exit. [generation] is its [timeline] token; obsolete once the worker is retired.
   */
  private inner class Worker(private val source: String, private val generation: Long) : Thread("nitroui-effect-audio") {
    @Volatile var cancelled = false
      private set
    @Volatile var track: AudioTrack? = null
      private set

    init {
      isDaemon = true
    }

    fun cancel() {
      cancelled = true
      track?.let { runCatching { it.pause(); it.flush() } }
      interrupt()
    }

    override fun run() {
      var downloaded: File? = null
      try {
        val remote = source.startsWith("http://") || source.startsWith("https://")
        if (remote) {
          updateControl { control.loading = true }
          downloaded = download(source)
          updateControl { control.loading = false }
        }
        while (!cancelled) {
          if (!awaitRunnable()) break
          playThrough(downloaded)
          updateControl { control.finished() }
        }
      } catch (_: PlaybackCancelled) {
        // Replaced or shut down.
      } catch (_: InterruptedException) {
        // Replaced or shut down.
      } catch (error: Throwable) {
        if (!cancelled) Log.e(TAG, "Effect audio playback failed for $source", error)
        updateControl { control.fail() }
      } finally {
        timeline.detach(generation)
        downloaded?.delete()
        synchronized(lock) {
          if (worker === this) worker = null
        }
        updateControl { if (control.running) control.setRunning(false) }
      }
    }

    /**
     * Changes [control] and publishes the phase, unless this worker was cancelled: after a source
     * switch [control] belongs to the next worker. The check runs under [lock], which `cancel()`
     * callers hold.
     */
    private inline fun updateControl(change: () -> Unit) {
      synchronized(lock) {
        if (cancelled) return
        change()
        changedLocked()
      }
    }

    private fun awaitRunnable(): Boolean = synchronized(lock) {
      while (!cancelled && !runnableLocked()) lock.wait()
      !cancelled
    }

    /** Pauses the track while playback is held and restarts it when released. False when cancelled. */
    private fun ensureRunning(track: AudioTrack): Boolean {
      if (cancelled) return false
      val runnable = synchronized(lock) { runnableLocked() }
      if (!runnable) {
        runCatching { track.pause() }
        updateControl { if (control.running) control.setRunning(false) }
        synchronized(lock) {
          while (!cancelled && !runnableLocked()) lock.wait()
        }
        if (cancelled) return false
      }
      if (track.playState != AudioTrack.PLAYSTATE_PLAYING) track.play()
      updateControl { if (!control.running) control.setRunning(true) }
      return !cancelled
    }

    private fun playThrough(downloaded: File?) {
      val extractor = MediaExtractor()
      var codec: MediaCodec? = null
      try {
        configureExtractor(extractor, downloaded)
        var trackIndex = -1
        var format: MediaFormat? = null
        for (i in 0 until extractor.trackCount) {
          val candidate = extractor.getTrackFormat(i)
          if (candidate.getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true) {
            trackIndex = i
            format = candidate
            break
          }
        }
        if (trackIndex < 0 || format == null) throw IOException("no audio track in $source")
        extractor.selectTrack(trackIndex)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: throw IOException("no MIME type")
        val writer = PcmWriter(format)
        try {
          if (mime == MediaFormat.MIMETYPE_AUDIO_RAW) {
            val raw = ByteBuffer.allocateDirect(64 * 1024).order(ByteOrder.nativeOrder())
            while (!cancelled) {
              raw.clear()
              val read = extractor.readSampleData(raw, 0)
              if (read < 0) {
                if (synchronized(lock) { loop }) {
                  extractor.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
                  continue
                }
                break
              }
              raw.position(0)
              raw.limit(read)
              if (!writer.write(raw)) return
              extractor.advance()
            }
          } else {
            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()
            decode(codec, extractor, writer)
          }
          if (!cancelled) writer.drain()
        } finally {
          writer.close()
        }
      } finally {
        runCatching { codec?.stop() }
        runCatching { codec?.release() }
        runCatching { extractor.release() }
      }
    }

    private fun decode(codec: MediaCodec, extractor: MediaExtractor, writer: PcmWriter) {
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      while (!cancelled) {
        if (!inputDone) {
          val inIndex = codec.dequeueInputBuffer(10_000)
          if (inIndex >= 0) {
            val input = codec.getInputBuffer(inIndex) ?: throw IOException("no codec input buffer")
            val size = extractor.readSampleData(input, 0)
            if (size < 0) {
              codec.queueInputBuffer(inIndex, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(inIndex, 0, size, extractor.sampleTime.coerceAtLeast(0L), 0)
              extractor.advance()
            }
          }
        }
        val outIndex = codec.dequeueOutputBuffer(info, 10_000)
        if (outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          writer.formatChanged(codec.outputFormat)
        } else if (outIndex >= 0) {
          val output = codec.getOutputBuffer(outIndex)
          val ok = if (output != null && info.size > 0) {
            output.position(info.offset)
            output.limit(info.offset + info.size)
            writer.write(output)
          } else true
          codec.releaseOutputBuffer(outIndex, false)
          if (!ok) return
          if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
            if (!synchronized(lock) { loop }) return
            // Loop without releasing the track, so the next pass follows on without a gap.
            extractor.seekTo(0, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
            codec.flush()
            inputDone = false
          }
        }
      }
    }

    /** Owns the `AudioTrack` for one pass and keys analysis frames by written position. */
    private inner class PcmWriter(initial: MediaFormat) {
      private var sampleRate = initial.integer(MediaFormat.KEY_SAMPLE_RATE, 44100)
      private var channels = initial.integer(MediaFormat.KEY_CHANNEL_COUNT, 1)
      private var encoding = initial.integer(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      private var current: AudioTrack? = null
      private var written = 0L
      private val analyzer = AudioSpectrumAnalyzer()
      private var mono = FloatArray(4096)

      fun formatChanged(format: MediaFormat) {
        val rate = format.integer(MediaFormat.KEY_SAMPLE_RATE, sampleRate)
        val count = format.integer(MediaFormat.KEY_CHANNEL_COUNT, channels)
        val pcm = format.integer(MediaFormat.KEY_PCM_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
        if (rate == sampleRate && count == channels && pcm == encoding) return
        if (current != null) {
          drain()
          close()
        }
        sampleRate = rate
        channels = count
        encoding = pcm
      }

      /** Analyzes and writes [pcm] from its position to its limit. False when cancelled. */
      fun write(pcm: ByteBuffer): Boolean {
        val track = current ?: open()
        pcm.order(ByteOrder.nativeOrder())
        analyze(pcm)
        val frameBytes = bytesPerSample() * channels
        val frames = pcm.remaining() / frameBytes
        while (pcm.hasRemaining()) {
          if (!ensureRunning(track)) return false
          val result = track.write(pcm, pcm.remaining(), AudioTrack.WRITE_BLOCKING)
          when {
            result == AudioTrack.ERROR_DEAD_OBJECT -> throw IOException("audio track died")
            result < 0 && synchronized(lock) { runnableLocked() } -> throw IOException("AudioTrack.write failed: $result")
            // A pause interrupts a blocking write; the loop waits and writes the rest.
            result == 0 && synchronized(lock) { runnableLocked() } -> sleep(5)
          }
        }
        written += frames
        return true
      }

      /** Waits until the track has played every written frame, so the end is not cut. */
      fun drain() {
        val track = current ?: return
        var lastHead = -1L
        var since = SystemClock.uptimeMillis()
        var stopped = false
        while (!cancelled) {
          if (!stopped && !ensureRunning(track)) return
          val head = runCatching { track.playbackHeadPosition.toLong() and 0xFFFFFFFFL }.getOrDefault(written)
          if (head >= written) return
          val now = SystemClock.uptimeMillis()
          if (head != lastHead) {
            lastHead = head
            since = now
          } else if (now - since > 400) {
            if (stopped) return
            // Fewer frames than the start threshold: stop() plays out what is buffered.
            track.stop()
            stopped = true
            since = now
          }
          sleep(10)
        }
      }

      fun close() {
        val track = current ?: return
        current = null
        this@Worker.track = null
        timeline.detach(generation)
        runCatching { track.stop() }
        track.release()
      }

      private fun open(): AudioTrack {
        val channelMask = when (channels) {
          1 -> AudioFormat.CHANNEL_OUT_MONO
          2 -> AudioFormat.CHANNEL_OUT_STEREO
          else -> throw IOException("unsupported channel count $channels")
        }
        val minBuffer = AudioTrack.getMinBufferSize(sampleRate, channelMask, encoding)
        if (minBuffer <= 0) throw IOException("unsupported PCM format: $sampleRate Hz, encoding $encoding")
        val track = AudioTrack.Builder()
          .setAudioAttributes(attributes)
          .setAudioFormat(
            AudioFormat.Builder().setEncoding(encoding).setSampleRate(sampleRate).setChannelMask(channelMask).build(),
          )
          .setBufferSizeInBytes(minBuffer * 2)
          .setTransferMode(AudioTrack.MODE_STREAM)
          .build()
        if (track.state != AudioTrack.STATE_INITIALIZED) {
          track.release()
          throw IOException("AudioTrack did not initialize")
        }
        written = 0L
        analyzer.reset()
        current = track
        this@Worker.track = track
        // False once this worker is retired: its successor keeps the timeline.
        timeline.attach(generation, track, sampleRate)
        return track
      }

      private fun bytesPerSample(): Int = if (encoding == AudioFormat.ENCODING_PCM_FLOAT) 4 else 2

      private fun analyze(pcm: ByteBuffer) {
        val start = pcm.position()
        val sampleBytes = bytesPerSample()
        val frameBytes = sampleBytes * channels
        val frames = pcm.remaining() / frameBytes
        if (frames <= 0) return
        if (mono.size < frames) mono = FloatArray(frames)
        val inverse = 1f / channels
        for (f in 0 until frames) {
          var sum = 0f
          for (c in 0 until channels) {
            val index = start + f * frameBytes + c * sampleBytes
            sum += if (sampleBytes == 4) pcm.getFloat(index) else pcm.getShort(index) / 32768f
          }
          mono[f] = sum * inverse
        }
        analyzer.push(mono, frames, sampleRate, written) { frame, sample -> timeline.push(generation, frame, sample) }
      }
    }

    private fun configureExtractor(extractor: MediaExtractor, downloaded: File?) {
      if (downloaded != null) {
        extractor.setDataSource(downloaded.absolutePath)
        return
      }
      if (source.startsWith("file://") || source.startsWith("/")) {
        val path = source.removePrefix("file://")
        if (!File(path).exists()) throw IOException("audio file not found: $path")
        extractor.setDataSource(path)
        return
      }
      val baseName = source.substringAfterLast('/').substringBeforeLast('.')
      val resId = appContext.resources.getIdentifier(baseName, "raw", appContext.packageName)
      if (resId != 0) {
        appContext.resources.openRawResourceFd(resId).use { afd ->
          extractor.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
        }
        return
      }
      val asset = runCatching { appContext.assets.openFd(source) }.getOrNull()
        ?: throw IOException("no raw resource, asset, file or URL matches $source")
      asset.use { afd -> extractor.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length) }
    }

    /** Copies [url] into the cache. A failed or cancelled copy deletes the partial file. */
    private fun download(url: String): File {
      val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 8000
        readTimeout = 15000
      }
      try {
        if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode} for $url")
        val destination = File.createTempFile("nitroui-audio-", ".audio", appContext.cacheDir)
        try {
          connection.inputStream.use { input ->
            destination.outputStream().use { output ->
              val chunk = ByteArray(16 * 1024)
              while (true) {
                if (cancelled) throw PlaybackCancelled()
                val read = input.read(chunk)
                if (read < 0) break
                output.write(chunk, 0, read)
              }
            }
          }
          return destination
        } catch (error: Throwable) {
          destination.delete()
          throw error
        }
      } finally {
        connection.disconnect()
      }
    }
  }
}

private fun MediaFormat.integer(key: String, fallback: Int): Int =
  if (containsKey(key)) getInteger(key) else fallback

/** Shares playback streams between effects. Main thread. */
internal object EffectAudioHub {
  private val nextId = AtomicInteger(1)
  private val handlers = HashMap<Int, (AudioPlaybackPhase) -> Unit>()
  private val delivered = HashMap<Int, AudioPlaybackPhase>()
  private var appContext: Context? = null
  private val registry = AudioChannelRegistry { source ->
    AndroidPlaybackSession(requireNotNull(appContext), source).also { session ->
      session.onPhaseChange = { phase -> notify(session, phase) }
    }
  }

  private var debugEventsInstalled = false

  fun makeSubscriberId(): Int = nextId.getAndIncrement()

  /**
   * Debuggable apps only: replays system audio events so an emulator can exercise the real
   * handlers. Unplugging headphones sends a protected broadcast the shell cannot send. From the host:
   * `adb shell am broadcast -a dev.nitroui.effects.AUDIO_DEBUG --es event <event> -p <package>`,
   * where `<event>` is `noisy`, `focus-loss-transient`, `focus-loss` or `focus-gain`.
   */
  private fun installDebugEvents(context: Context) {
    if (debugEventsInstalled) return
    debugEventsInstalled = true
    if ((context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) == 0) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        val event = intent.getStringExtra("event") ?: return
        Log.d(TAG, "Effect audio debug event $event")
        synchronized(this@EffectAudioHub) { registry.allSessions.toList() }.forEach { it.debugEvent(event) }
      }
    }
    ContextCompat.registerReceiver(
      context,
      receiver,
      IntentFilter("dev.nitroui.effects.AUDIO_DEBUG"),
      ContextCompat.RECEIVER_EXPORTED,
    )
  }

  @Synchronized
  fun update(
    subscriberId: Int,
    context: Context,
    mode: String,
    source: String,
    requested: Boolean,
    visible: Boolean,
    loop: Boolean,
    channel: String,
    onPhase: (AudioPlaybackPhase) -> Unit,
  ) {
    appContext = context.applicationContext
    installDebugEvents(context.applicationContext)
    handlers[subscriberId] = onPhase
    registry.update(subscriberId, mode, source, requested, visible, loop, channel)
    val session = registry.session(subscriberId)
    if (session != null) deliver(session.phase, subscriberId) else delivered.remove(subscriberId)
  }

  @Synchronized
  fun detach(subscriberId: Int) {
    handlers.remove(subscriberId)
    delivered.remove(subscriberId)
    registry.detach(subscriberId)
  }

  @Synchronized
  fun sample(subscriberId: Int): AudioAnalysisSample? = registry.session(subscriberId)?.sample()

  /** True only while audio is actually reaching the output. */
  @Synchronized
  fun isPlaying(subscriberId: Int): Boolean = registry.session(subscriberId)?.phase == AudioPlaybackPhase.PLAYING

  @Synchronized
  private fun notify(session: AndroidPlaybackSession, phase: AudioPlaybackPhase) {
    registry.subscriberIds(session).forEach { deliver(phase, it) }
  }

  private fun deliver(phase: AudioPlaybackPhase, id: Int) {
    if (delivered[id] == phase) return
    delivered[id] = phase
    handlers[id]?.invoke(phase)
  }
}
