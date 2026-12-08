internal import Darwin
internal import Foundation
internal import NitroModules
internal import QuartzCore
internal import UIKit

/// Frame, scrub, draw and memory measurements for the example app's chart benchmarks.
final class HybridChartBenchmark: HybridChartBenchmarkSpec {
  private var frames: FrameRecorder?
  private var scrub: ScrubDriver?
  private var probe: TipProbe?
  private var mark: CFTimeInterval = 0

  func startFrames() throws {
    frames?.stop()
    let recorder = FrameRecorder()
    recorder.start()
    frames = recorder
  }

  func stopFrames() throws -> String {
    guard let recorder = frames else { return "{}" }
    recorder.stop()
    frames = nil
    return recorder.report()
  }

  func startScrub(target: any HybridNativeChartViewSpec, seconds: Double) throws -> Bool {
    guard let host = target as? HybridNativeChartView, host.view.bounds.width > 0 else { return false }
    scrub?.stop()
    let driver = ScrubDriver(canvas: host.view, seconds: max(seconds, 0.1))
    scrub = driver
    driver.start()
    return true
  }

  func scrubResult() throws -> String {
    guard let driver = scrub, let result = driver.result else { return "" }
    scrub = nil
    return result
  }

  func startTipProbe(target: any HybridNativeChartViewSpec, seconds: Double) throws -> Bool {
    guard let host = target as? HybridNativeChartView, host.view.liveMode else { return false }
    probe?.stop()
    let next = TipProbe(canvas: host.view, seconds: max(seconds, 0.1))
    probe = next
    next.start()
    return true
  }

  func tipProbeResult() throws -> String {
    guard let current = probe, let result = current.result else { return "" }
    probe = nil
    return result
  }

  func markStart() throws {
    mark = CACurrentMediaTime()
  }

  func drawMs(target: any HybridNativeChartViewSpec) throws -> Double {
    guard let host = target as? HybridNativeChartView, host.view.lastDrawAt > 0, mark > 0 else { return -1 }
    return (host.view.lastDrawAt - mark) * 1000
  }

  func memoryMB() throws -> Double {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let result = withUnsafeMutablePointer(to: &info) { pointer in
      pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    guard result == KERN_SUCCESS else { return -1 }
    return Double(info.phys_footprint) / 1_048_576
  }

  func log(message: String) throws {
    NSLog("ChartBench %@", message)
  }
}

/// Percentiles of a list of milliseconds, as JSON fields.
enum BenchmarkStats {
  static func summary(_ values: [Double]) -> [String: Double] {
    guard !values.isEmpty else { return ["count": 0] }
    let sorted = values.sorted()
    func at(_ fraction: Double) -> Double {
      sorted[min(sorted.count - 1, Int((Double(sorted.count - 1) * fraction).rounded()))]
    }
    let mean = sorted.reduce(0, +) / Double(sorted.count)
    return ["count": Double(sorted.count), "mean": mean, "p50": at(0.5), "p95": at(0.95), "p99": at(0.99), "max": sorted.last ?? 0]
  }

  static func json(_ object: [String: Any]) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]) else { return "{}" }
    return String(data: data, encoding: .utf8) ?? "{}"
  }
}

/// Records the interval between display frames. A frame that took more than one and a half
/// intervals missed its deadline; the frames it skipped count as dropped.
final class FrameRecorder: NSObject {
  private var link: CADisplayLink?
  private var last: CFTimeInterval = 0
  private var intervals: [Double] = []
  private var expected: [Double] = []

  func start() {
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  func stop() {
    link?.invalidate()
    link = nil
  }

  @objc private func tick(_ link: CADisplayLink) {
    if last > 0 {
      intervals.append((link.timestamp - last) * 1000)
      expected.append(max(link.targetTimestamp - link.timestamp, 1.0 / 120) * 1000)
    }
    last = link.timestamp
  }

  func report() -> String {
    var dropped = 0
    for (index, interval) in intervals.enumerated() {
      let budget = expected[index]
      if interval > budget * 1.5 { dropped += Int((interval / budget).rounded()) - 1 }
    }
    let budget = expected.isEmpty ? 16.67 : expected.sorted()[expected.count / 2]
    var object: [String: Any] = BenchmarkStats.summary(intervals)
    object["dropped"] = dropped
    object["refreshRate"] = (1000 / budget).rounded()
    return BenchmarkStats.json(object)
  }
}

/// A finger that never stops: one scrub move per display frame, sweeping across the chart once a
/// second. Each move's main-thread time includes the canvas update and the Core Animation commit.
final class ScrubDriver: NSObject {
  private weak var canvas: ChartCanvasView?
  private let seconds: Double
  private var link: CADisplayLink?
  private var begin: CFTimeInterval = 0
  private var last: CFTimeInterval = 0
  private var work: [Double] = []
  private var intervals: [Double] = []
  private var expected: [Double] = []
  private(set) var result: String?

  init(canvas: ChartCanvasView, seconds: Double) {
    self.canvas = canvas
    self.seconds = seconds
  }

  func start() {
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  func stop() {
    link?.invalidate()
    link = nil
  }

  @objc private func tick(_ link: CADisplayLink) {
    guard let canvas else {
      finish(nil)
      return
    }
    let now = link.timestamp
    if begin == 0 { begin = now }
    let elapsed = now - begin
    if last > 0 {
      intervals.append((now - last) * 1000)
      expected.append(max(link.targetTimestamp - link.timestamp, 1.0 / 120) * 1000)
    }
    last = now
    let phase = elapsed.truncatingRemainder(dividingBy: 2)
    let fraction = phase < 1 ? phase : 2 - phase
    let x = CGFloat(0.02 + fraction * 0.96) * canvas.bounds.width
    let started = CACurrentMediaTime()
    if elapsed >= seconds {
      canvas.benchmarkTrack(x, phase: "end")
      CATransaction.flush()
      finish(canvas)
      return
    }
    canvas.benchmarkTrack(x, phase: work.isEmpty ? "begin" : "move")
    CATransaction.flush()
    work.append((CACurrentMediaTime() - started) * 1000)
  }

  private func finish(_ canvas: ChartCanvasView?) {
    stop()
    var dropped = 0
    for (index, interval) in intervals.enumerated() {
      let budget = expected[index]
      if interval > budget * 1.5 { dropped += Int((interval / budget).rounded()) - 1 }
    }
    let budget = expected.isEmpty ? 16.67 : expected.sorted()[expected.count / 2]
    result = BenchmarkStats.json([
      "moves": work.count,
      "work": BenchmarkStats.summary(work),
      "frames": BenchmarkStats.summary(intervals),
      "dropped": dropped,
      "refreshRate": (1000 / budget).rounded(),
      "ok": canvas != nil,
    ])
  }
}

/// The tip acceptance probe: every display frame it reads, from what Core Animation shows, where the
/// live line's path ends and where the dot and the pulse ring are, and keeps the distances.
final class TipProbe: NSObject {
  private weak var canvas: ChartCanvasView?
  private let seconds: Double
  private var link: CADisplayLink?
  private var begin: CFTimeInterval = 0
  private var frames = 0
  private var maxSeries = 0
  private var distances: [Double] = []
  private var ringDistances: [Double] = []
  private var expected: [Double] = []
  private(set) var result: String?

  init(canvas: ChartCanvasView, seconds: Double) {
    self.canvas = canvas
    self.seconds = seconds
  }

  func start() {
    let link = CADisplayLink(target: self, selector: #selector(tick(_:)))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  func stop() {
    link?.invalidate()
    link = nil
  }

  @objc private func tick(_ link: CADisplayLink) {
    guard let canvas else {
      finish(ok: false)
      return
    }
    if begin == 0 { begin = link.timestamp }
    frames += 1
    expected.append(max(link.targetTimestamp - link.timestamp, 1.0 / 120) * 1000)
    let sample = canvas.tipProbeSample()
    if sample.heads > 0 {
      maxSeries = max(maxSeries, sample.heads)
      distances.append(sample.dot)
      if let ring = sample.ring { ringDistances.append(ring) }
    }
    if link.timestamp - begin >= seconds { finish(ok: true) }
  }

  private func finish(ok: Bool) {
    stop()
    let budget = expected.isEmpty ? 16.67 : expected.sorted()[expected.count / 2]
    let sorted = distances.sorted()
    let p99 = sorted.isEmpty ? 0 : sorted[min(sorted.count - 1, Int((Double(sorted.count - 1) * 0.99).rounded()))]
    result = BenchmarkStats.json([
      "frames": frames,
      "withHead": distances.count,
      "maxSeries": maxSeries,
      "maxDistance": sorted.last ?? 0,
      "p99Distance": p99,
      "maxPulseDistance": ringDistances.max() ?? 0,
      "pulseFrames": ringDistances.count,
      "refreshRate": (1000 / budget).rounded(),
      "ok": ok,
    ])
  }
}
