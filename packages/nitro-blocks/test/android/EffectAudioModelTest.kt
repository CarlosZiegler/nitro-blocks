package com.margelo.nitro.uikit

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.sin

// Runs `EffectAudioModel.kt` on the JVM: playback control, the played-sample queue, channel
// bookkeeping and the spectrum analyzer. Mirrors `test/ios/EffectAudioModelMain.swift`.

private class FakeSession(initial: String) : AudioChannelSession {
  override var source: String = initial
    private set
  val replaced = mutableListOf<String>()
  val applied = mutableListOf<Triple<Boolean?, Boolean, Boolean>>()
  var closed = false

  override fun replaceSource(source: String) {
    this.source = source
    replaced += source
  }

  override fun apply(loop: Boolean?, wanted: Boolean, restart: Boolean) {
    applied += Triple(loop, wanted, restart)
  }

  override fun shutdown() {
    closed = true
  }
}

fun main() {
  control()
  queue()
  channels()
  analyzer()
  timelineOwnership()
  staleAttachAfterSourceSwitch()
  println("effect audio model ok")
}

private fun control() {
  val c = AudioPlaybackControl()
  check(c.phase == AudioPlaybackPhase.IDLE)
  c.request(wanted = true, restart = true)
  check(c.shouldRun && c.phase == AudioPlaybackPhase.LOADING)
  c.setRunning(true)
  check(c.phase == AudioPlaybackPhase.PLAYING)

  // A call (transient focus loss) holds playback and hands it back when focus returns.
  c.interruptionBegan()
  check(!c.shouldRun && c.phase == AudioPlaybackPhase.INTERRUPTED)
  c.interruptionEnded(shouldResume = true)
  check(c.shouldRun)

  c.interruptionBegan()
  c.interruptionEnded(shouldResume = false)
  check(!c.shouldRun && c.phase == AudioPlaybackPhase.INTERRUPTED)
  c.request(wanted = true, restart = false)
  check(!c.shouldRun) { "re-applying playing: true must not resume a latched hold" }
  c.request(wanted = false, restart = false)
  c.request(wanted = true, restart = true)
  check(c.shouldRun)

  // Headphones unplugged or focus lost for good: paused until the app asks again.
  c.outputLost()
  c.interruptionEnded(shouldResume = true)
  check(!c.shouldRun && c.phase == AudioPlaybackPhase.INTERRUPTED)
  c.request(wanted = true, restart = true)
  check(c.shouldRun)

  c.setRunning(true)
  c.finished()
  check(!c.shouldRun && !c.running && c.phase == AudioPlaybackPhase.ENDED)
  c.request(wanted = true, restart = true)
  c.fail()
  check(!c.shouldRun && c.phase == AudioPlaybackPhase.FAILED)
  c.request(wanted = false, restart = false)
  check(c.phase == AudioPlaybackPhase.FAILED)
  c.request(wanted = true, restart = true)
  check(c.shouldRun)
  c.setRunning(true)
  c.request(wanted = false, restart = false)
  c.setRunning(false)
  check(c.phase == AudioPlaybackPhase.PAUSED)
}

private fun queue() {
  val q = PlayedSampleQueue(capacity = 4)
  val a = AudioAnalysisSample(level = 0.1)
  val b = AudioAnalysisSample(level = 0.2)
  val c = AudioAnalysisSample(level = 0.3)
  q.push(512, a)
  q.push(1024, b)
  q.push(1536, c)
  // Nothing is released before the speaker reaches it.
  check(q.take(511) == null)
  check(q.take(1100) == b && q.count == 1)
  check(q.take(1100) == null)
  check(q.take(9999) == c && q.count == 0)
  for (i in 0 until 6) q.push(i.toLong(), AudioAnalysisSample(level = i.toDouble()))
  check(q.count == 4)
  check(q.take(1) == null) { "the oldest frames are dropped when the queue is full" }
  check(q.take(5)?.level == 5.0)
  q.push(1, a)
  q.clear()
  check(q.count == 0 && q.take(100) == null)
}

private fun channels() {
  val made = mutableListOf<FakeSession>()
  val registry = AudioChannelRegistry { source -> FakeSession(source).also { made += it } }
  registry.update(1, "playback", "a.m4a", true, true, false, "")
  registry.update(2, "playback", "a.m4a", true, true, false, "")
  check(made.size == 2)
  registry.detach(1)
  registry.detach(2)
  check(made.all { it.closed })

  made.clear()
  registry.update(3, "playback", "a.m4a", true, true, false, "c")
  registry.update(4, "playback", "a.m4a", false, true, false, "c")
  check(made.size == 1)
  val shared = made[0]
  check(shared.applied.last().second)

  // One subscriber switches the source: the same stream switches, and both stay on it.
  registry.update(4, "playback", "b.m4a", false, true, false, "c")
  check(made.size == 1 && shared.replaced == listOf("b.m4a") && shared.source == "b.m4a")
  check(registry.session(3) === shared && registry.session(4) === shared)
  check(registry.subscriberIds(shared) == listOf(3, 4))
  registry.update(3, "playback", "a.m4a", true, true, false, "c")
  check(shared.replaced == listOf("b.m4a"))
  registry.update(5, "playback", "c.m4a", false, true, false, "c")
  check(shared.replaced == listOf("b.m4a", "c.m4a") && registry.subscriberIds(shared) == listOf(3, 4, 5))

  registry.update(3, "playback", "a.m4a", true, false, false, "c")
  check(!shared.applied.last().second)
  registry.update(4, "playback", "c.m4a", true, true, false, "c")
  check(shared.applied.last().second && shared.applied.last().third)

  registry.detach(4)
  check(!shared.closed && !shared.applied.last().second)
  registry.update(5, "manual", "", false, true, false, "c")
  check(!shared.closed)
  registry.detach(3)
  check(shared.closed && registry.sessionCount == 0)
}

private fun analyzer() {
  val rate = 48_000
  fun run(hz: Double, amplitude: Float): List<Pair<Long, AudioAnalysisSample>> {
    val analyzer = AudioSpectrumAnalyzer()
    val count = 4096
    val tone = FloatArray(count) { (amplitude * sin(2 * PI * hz * it / rate)).toFloat() }
    val frames = mutableListOf<Pair<Long, AudioAnalysisSample>>()
    analyzer.push(tone.copyOfRange(0, 1000), 1000, rate, 10_000) { f, s -> frames += f to s }
    analyzer.push(tone.copyOfRange(1000, count), count - 1000, rate, 11_000) { f, s -> frames += f to s }
    return frames
  }
  val low = run(150.0, 0.5f)
  check(low.map { it.first } == listOf(10_512L, 11_024L, 11_536L, 12_048L, 12_560L, 13_072L, 13_584L)) {
    low.map { it.first }.toString()
  }
  val l = low.last().second
  check(l.low > 0.8 && l.high < 0.2 && l.level > 0.5) { l.toString() }
  val high = run(4_000.0, 0.5f).last().second
  check(high.high > 0.8 && high.low < 0.2) { high.toString() }
  var out: AudioAnalysisSample? = null
  AudioSpectrumAnalyzer().push(FloatArray(1024), 1024, rate, 0) { _, s -> out = s }
  check(out == AudioAnalysisSample.SILENT) { out.toString() }
}

private class FakeTrack(var head: Long)

/**
 * The interleaving from the review: on a source switch the next worker attaches its track before
 * the cancelled worker has finished. The old worker's last analysis frames and its cleanup
 * (`PcmWriter.close()` and the `finally` of `run()`) must not touch the new worker's timeline.
 */
private fun timelineOwnership() {
  val timeline = PlaybackTimeline<FakeTrack> { track, _ -> track.head }
  val old = FakeTrack(0)
  val next = FakeTrack(0)
  val a = AudioAnalysisSample(level = 0.25)
  val b = AudioAnalysisSample(level = 0.75)

  val first = timeline.begin() // ensureWorkerLocked() for worker 1
  check(timeline.attach(first, old, sampleRate = 44100))
  timeline.push(first, frame = 0, sample = a)
  check(timeline.sample(playing = true) == a)

  // replaceSource(): retire worker 1, start worker 2, which opens its track first.
  timeline.clear()
  val second = timeline.begin()
  check(timeline.attach(second, next, sampleRate = 48000))
  timeline.push(first, frame = 256, sample = a) // worker 1 analyzed one more buffer
  timeline.push(second, frame = 512, sample = b)
  next.head = 300
  check(timeline.sample(playing = true) == AudioAnalysisSample.SILENT) {
    "a frame from the cancelled worker reached the new track's timeline"
  }

  timeline.detach(first) // worker 1: PcmWriter.close()
  timeline.detach(first) // worker 1: finally in run()
  next.head = 600
  check(timeline.sample(playing = true) == b) { "the cancelled worker's cleanup detached the new track" }

  timeline.detach(second)
  next.head = 2000
  timeline.push(second, frame = 1024, sample = a)
  check(timeline.sample(playing = true) == AudioAnalysisSample.SILENT) { "a detached owner still feeds analysis" }

  // Session shutdown: no generation is current any more, not even the last one.
  timeline.clear()
  check(!timeline.attach(second, next, sampleRate = 48000)) { "a worker attached after shutdown" }
}

/**
 * The late-attach interleaving: worker 1 is inside `PcmWriter.open()` (building its `AudioTrack`)
 * when the source switches, and only reaches `timeline.attach` after worker 2 has attached and is
 * pushing frames. Real threads, ordered by latches so the interleaving is the same on every run.
 */
private fun staleAttachAfterSourceSwitch() {
  val timeline = PlaybackTimeline<FakeTrack> { track, _ -> track.head }
  val old = FakeTrack(0)
  val next = FakeTrack(0)
  val stale = AudioAnalysisSample(level = 0.1)
  val fresh = AudioAnalysisSample(level = 0.9)
  val later = AudioAnalysisSample(level = 0.6)

  val oldAtOpen = CountDownLatch(1)
  val releaseOld = CountDownLatch(1)
  val oldAttached = AtomicReference<Boolean>()

  val first = timeline.begin() // worker 1 created under the session lock
  val oldWorker = thread(name = "old-worker") {
    oldAtOpen.countDown() // inside open(), before attach
    check(releaseOld.await(5, TimeUnit.SECONDS)) { "old worker was never released" }
    oldAttached.set(timeline.attach(first, old, sampleRate = 44100))
    timeline.push(first, frame = 0, sample = stale)
    timeline.detach(first) // PcmWriter.close()
    timeline.detach(first) // finally in run()
  }
  check(oldAtOpen.await(5, TimeUnit.SECONDS)) { "old worker never reached open()" }

  // replaceSource(): retire worker 1 and start worker 2 in one critical section.
  timeline.clear()
  val second = timeline.begin()
  val newAttached = AtomicReference<Boolean>()
  val newWorker = thread(name = "new-worker") {
    newAttached.set(timeline.attach(second, next, sampleRate = 48000))
    timeline.push(second, frame = 0, sample = fresh)
  }
  newWorker.join(5_000)
  check(!newWorker.isAlive && newAttached.get() == true) { "the new worker could not attach" }

  releaseOld.countDown()
  oldWorker.join(5_000)
  check(!oldWorker.isAlive) { "old worker did not finish" }
  check(oldAttached.get() == false) { "the retired worker's late attach was accepted" }

  next.head = 10
  check(timeline.sample(playing = true) == fresh) { "the retired worker took the timeline back" }

  timeline.push(second, frame = 512, sample = later)
  next.head = 600
  check(timeline.sample(playing = true) == later) { "the new worker's pushes stopped reaching analysis" }
}
