package com.margelo.nitro.foldable

/** JVM tests for [MonitorCore]. Run with `sh test/android/run.sh`. */
private class Activity(val name: String) {
  override fun toString() = name
}

private class Recorder : MonitorEffects<Activity> {
  val tracking = mutableSetOf<Activity>()
  val log = mutableListOf<String>()
  var sensor = false
  var timeoutScheduled = false
  var registrationWorks = true

  override fun startTracking(owner: Activity) { check(tracking.add(owner)) { "$owner tracked twice" }; log += "start $owner" }
  override fun stopTracking(owner: Activity) { check(tracking.remove(owner)) { "$owner was not tracked" }; log += "stop $owner" }
  override fun setSensor(running: Boolean): Boolean { sensor = running && registrationWorks; return sensor }
  override fun scheduleOneShotTimeout() { timeoutScheduled = true }
  override fun cancelOneShotTimeout() { timeoutScheduled = false }
}

private var failures = 0
private fun test(name: String, body: () -> Unit) {
  try { body(); println("ok   $name") } catch (error: Throwable) { failures++; println("FAIL $name: ${error.message}") }
}
private fun expect(actual: Any?, expected: Any?, what: String) {
  if (actual != expected) throw AssertionError("$what: expected $expected, got $actual")
}

fun main() {
  test("the new Activity keeps tracking when the old one stops after it started") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val old = Activity("old"); val new = Activity("new")
    core.bind(old); core.onStart(old); core.addAngleObserver()
    expect(effects.sensor, true, "sensor before recreation")
    core.bind(new); core.onStart(new)
    core.onStop(old); core.onDestroy(old)
    expect(effects.tracking, setOf(new), "tracked owners")
    expect(effects.sensor, true, "sensor after the old Activity stopped")
    expect(core.owner, new, "owner")
  }

  test("binding releases only the previous owner's listeners") {
    val effects = Recorder()
    val core = MonitorCore(effects)
    val a = Activity("a"); val b = Activity("b")
    core.bind(a); core.onStart(a); core.bind(b)
    expect(effects.tracking, emptySet<Activity>(), "tracked after rebinding")
    core.onStart(b)
    expect(effects.log, listOf("start a", "stop a", "start b"), "effects")
  }

  test("stale start and stop callbacks are ignored") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val a = Activity("a"); val b = Activity("b")
    core.bind(a); core.bind(b); core.onStart(a)
    expect(effects.tracking, emptySet<Activity>(), "a stale start tracks nothing")
    core.onStart(b); core.onStop(a)
    expect(effects.tracking, setOf(b), "a stale stop leaves b tracking")
  }

  test("the angle sensor runs only while the owner is started") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val a = Activity("a")
    core.bind(a); core.addAngleObserver()
    expect(effects.sensor, false, "before start")
    core.onStart(a)
    expect(effects.sensor, true, "started")
    core.onStop(a)
    expect(effects.sensor, false, "stopped")
    core.onStart(a); core.removeAngleObserver()
    expect(effects.sensor, false, "last observer left")
  }

  test("a single reading stops the sensor and expires on the next layout change") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val a = Activity("a")
    core.bind(a); core.onStart(a); core.requestOneShot()
    expect(effects.sensor, true, "reading requested")
    expect(effects.timeoutScheduled, true, "timeout scheduled")
    core.onSensorReading(0f)
    expect(effects.sensor, false, "after the reading")
    expect(effects.timeoutScheduled, false, "timeout cancelled")
    expect(core.angleForLayout, 0f, "closed sample for the current layout")

    core.onWindowLayoutInfo(changed = true)
    expect(core.angleForLayout, null, "changed layout needs a new sample")
    expect(core.oneShotPending, true, "replacement sample requested")
  }

  test("streaming samples outlive a late flat FoldingFeature and the switch to the cover display") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val activity = Activity("foldable")
    core.bind(activity)
    core.addAngleObserver()
    core.onStart(activity)
    expect(core.sensorRunning, true, "continuous hinge sensor")

    core.onSensorReading(90f)
    core.onWindowLayoutInfo(changed = true) // The first FoldingFeature still reports FLAT.
    expect(core.angleForLayout, 90f, "partially open sample overrides the stale FLAT feature")

    core.onSensorReading(0f)
    core.onWindowLayoutInfo(changed = true) // The cover window has no FoldingFeature.
    expect(core.angleForLayout, 0f, "closed sample remains available without a fold feature")
    expect(core.oneShotPending, false, "streaming needs no replacement request")
  }

  test("a single reading gives up when no event arrives") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val a = Activity("a")
    core.bind(a); core.onStart(a); core.requestOneShot(); core.oneShotTimedOut()
    expect(effects.sensor, false, "after the timeout")
    expect(core.oneShotPending, false, "pending")
  }

  test("no single reading while stopped, without a sensor, or while streaming") {
    val effects = Recorder()
    val a = Activity("a")
    val stopped = MonitorCore(effects, hasSensor = true).apply { bind(a); requestOneShot() }
    expect(stopped.oneShotPending, false, "stopped")
    val noSensor = MonitorCore(Recorder()).apply { bind(a); onStart(a); requestOneShot() }
    expect(noSensor.oneShotPending, false, "no sensor")
    val streaming = MonitorCore(Recorder(), hasSensor = true).apply { bind(a); onStart(a); addAngleObserver(); requestOneShot() }
    expect(streaming.oneShotPending, false, "streaming")
  }

  test("rebinding clears a pending reading of the old owner") {
    val effects = Recorder()
    val core = MonitorCore(effects, hasSensor = true)
    val a = Activity("a"); val b = Activity("b")
    core.bind(a); core.onStart(a); core.requestOneShot(); core.bind(b)
    expect(core.oneShotPending, false, "pending")
    expect(effects.sensor, false, "sensor")
    expect(effects.timeoutScheduled, false, "timeout")
  }

  test("a failed registration is not reported as running") {
    val effects = Recorder().apply { registrationWorks = false }
    val core = MonitorCore(effects, hasSensor = true)
    val a = Activity("a")
    core.bind(a); core.onStart(a); core.addAngleObserver()
    expect(core.sensorRunning, false, "running")
  }

  if (failures > 0) { println("$failures failed"); kotlin.system.exitProcess(1) }
  println("all passed")
}
