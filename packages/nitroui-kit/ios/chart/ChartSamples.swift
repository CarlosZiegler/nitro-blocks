internal import KitChartCore
internal import QuartzCore
internal import UIKit

/// How the host shows samples it keeps, from its props.
struct SamplesConfig: Equatable {
  var seriesCount = 1
  var capacity = 0
  var curve = "monotone"
  var reduction = "auto"
  var visibleSamples = 0
  /// Fixed domain bounds; nil follows the data.
  var domainMin: Double?
  var domainMax: Double?
  var gridTicks = 4.0
  var sampleInterval = 0.0
  var accessibilityBins = 0

  var live: Bool { sampleInterval > 0 }
}

/// How a live line moves, from its props (see `KCLiveConfig`).
struct LiveSettings: Equatable {
  var window = 30.0
  var smoothing = 0.08
  var exaggerate = false
  var paused = false
  /// `off`, `detect`, `up`, `down` or `flat`.
  var momentum = "off"
  var pulse = true
  var loading = false
  var hiddenSeries: UInt32 = 0
}

/// The samples a chart view owns, in the shared C++ core. A still series is drawn by index; a live
/// one by time, from the core's per-frame step (`stepLive`), which also eases its value domain.
final class ChartSamples {
  /// The session shared with the JavaScript `ChartSamplesStore`; nil until one is adopted.
  private var core: OpaquePointer?
  private(set) var config = SamplesConfig()
  private(set) var settings = LiveSettings()
  private var snap = false
  /// The latest live step.
  private(set) var frame = KCLiveFrame()
  private(set) var shownMin = 0.0
  private(set) var shownMax = 1.0
  private(set) var targetMin = 0.0
  private(set) var targetMax = 1.0
  private var hasDomain = false
  private var binsRevision: Int64 = -1
  private var binPeaks: [Int] = []
  private var binMeans: [Double] = []
  /// Called when the data's domain changes.
  var onDomain: ((Double, Double) -> Void)?

  deinit {
    if let core { kc_chart_release(core) }
  }

  private var handle = 0.0

  private func adopt(_ next: Double) {
    guard next != handle else { return }
    handle = next
    let session = next > 0 && next.isFinite ? kc_chart_acquire(Int64(next)) : nil
    if let core { kc_chart_release(core) }
    core = session
    hasDomain = false
    frame = KCLiveFrame()
    binsRevision = -1
  }

  var revision: Int64 { core.map { kc_chart_revision($0) } ?? -1 }
  var firstIndex: Int { core.map { Int(kc_chart_first_index($0)) } ?? 0 }
  var lastIndex: Int { core.map { Int(kc_chart_last_index($0)) } ?? -1 }
  var isEmpty: Bool { lastIndex < 0 }
  var count: Int { isEmpty ? 0 : lastIndex - firstIndex + 1 }

  /// Applies the settled props to the incoming store without resizing either store with stale props.
  @discardableResult
  func configure(_ next: SamplesConfig, handle: Double) -> Bool {
    guard next != config || handle != self.handle else { return false }
    adopt(handle)
    config = next
    applyConfig()
    return true
  }

  private func applyConfig() {
    guard let core else { return }
    let next = config
    var raw = KCConfig(
      seriesCount: Int32(max(next.seriesCount, 1)),
      capacity: Int64(max(next.capacity, 0)),
      curve: next.curve == "linear" ? 1 : next.curve == "step" ? 2 : 0,
      reduction: next.reduction == "lttb" ? 1 : next.reduction == "minmax" ? 2 : next.reduction == "none" ? 3 : 0,
      live: next.live ? 1 : 0,
      includeZero: 0,
      nice: 1,
      tickCount: next.gridTicks > 0 ? next.gridTicks : 4,
      fixedMin: next.domainMin ?? .nan,
      fixedMax: next.domainMax ?? .nan
    )
    kc_chart_configure(core, &raw)
    refreshDomain()
    applyLive()
  }

  /// Sets how the live line moves; `snap` when motion is reduced.
  func configureLive(_ next: LiveSettings, snap reduced: Bool) {
    guard next != settings || reduced != snap else { return }
    settings = next
    snap = reduced
    applyLive()
  }

  private func applyLive() {
    guard let core, config.live else { return }
    let mode: Int32 = switch settings.momentum {
    case "detect": 1
    case "up": 2
    case "down": 3
    case "flat": 4
    default: 0
    }
    var raw = KCLiveConfig(
      window: settings.window,
      smoothing: settings.smoothing,
      exaggerate: settings.exaggerate ? 1 : 0,
      snap: snap ? 1 : 0,
      paused: settings.paused ? 1 : 0,
      momentum: mode,
      pulse: settings.pulse ? 1 : 0,
      loading: settings.loading ? 1 : 0,
      hiddenSeries: settings.hiddenSeries
    )
    kc_chart_live_configure(core, &raw)
  }

  /// The store replaced a series (`appended` -1) or appended to it. A still chart lands on the new
  /// domain; a live one eases on its clock.
  func changed(series: Int, appended: Int) {
    binsRevision = -1
    if !config.live { refreshDomain() }
  }

  private func refreshDomain() {
    guard let core else { return }
    var min = 0.0
    var max = 1.0
    kc_chart_domain(core, &min, &max)
    setDomain(min, max)
    hasDomain = hasDomain || !isEmpty
  }

  private func setDomain(_ min: Double, _ max: Double) {
    let changed = min != targetMin || max != targetMax
    targetMin = min
    targetMax = max
    if changed { onDomain?(min, max) }
  }

  /// Advances the live line to `now` (chart clock seconds): the head, the domain, the cues.
  func stepLive(_ now: Double) {
    guard let core, config.live else { return }
    kc_chart_live_step(core, now, &frame)
    shownMin = frame.min
    shownMax = frame.max
    if frame.hasHead != 0 { setDomain(frame.targetMin, frame.targetMax) }
  }

  /// The chart clock now: seconds since the Unix epoch, as `Date.now() / 1000`.
  static var now: Double { kc_chart_now() }

  /// What a still plot shows, at `pixels` physical pixels wide.
  func view(pixels: Double) -> KCView {
    let first = firstIndex
    let last = lastIndex
    let total = count
    let visible = config.visibleSamples > 0 ? config.visibleSamples : total
    let span = Double(Swift.max(visible - 1, 1))
    let start = config.visibleSamples > 0 && total > visible ? Double(last) - span : Double(first)
    return KCView(start: start, span: span, min: shownMin, max: shownMax, pixels: Swift.max(pixels, 1))
  }

  /// Unit x of a sample of a live line with its head at unit x `headX`.
  func liveUnitX(series: Int = 0, index: Int, headX: Double) -> Double {
    guard let core else { return .nan }
    let time = kc_chart_time(core, Int32(series), Int64(index))
    let window = frame.window > 0 ? frame.window : 1
    return (time - (frame.now - window)) / window * headX
  }

  /// The time and value where a live line's first visible series crosses unit x.
  func liveScrub(unitX: Double, headX: Double, series: Int) -> (time: Double, value: Double, unitY: Double)? {
    guard let core else { return nil }
    let x = Swift.min(Swift.max(unitX, 0), headX)
    let y = kc_chart_path_y(core, Int32(series), x)
    guard y.isFinite else { return nil }
    let time = kc_chart_live_time_at(core, x, headX)
    // The value at that height in halves, finite for any finite domain.
    let half = frame.max / 2 - frame.min / 2
    let value = (frame.max / 2 - y * half) * 2
    return (time, value, y)
  }

  /// Builds one series of a live line ending at its head and calls `body` with the path data and the
  /// head in the unit square (nil without one).
  func withLivePath<R>(series: Int, headX: Double, pixels: Double, _ body: (UnsafeBufferPointer<Float>, CGPoint?) -> R) -> R {
    guard let core else { return body(UnsafeBufferPointer(start: nil, count: 0), nil) }
    var length: Int32 = 0
    var head: (Float, Float) = (.nan, .nan)
    let pointer = withUnsafeMutablePointer(to: &head) {
      $0.withMemoryRebound(to: Float.self, capacity: 2) { kc_chart_build_live(core, Int32(series), headX, pixels, &length, $0) }
    }
    let tip = head.0.isFinite && head.1.isFinite ? CGPoint(x: CGFloat(head.0), y: CGFloat(head.1)) : nil
    return body(UnsafeBufferPointer(start: pointer, count: Int(length)), tip)
  }

  /// The loading placeholder's path data at chart-clock `time`.
  func withPlaceholder<R>(time: Double, _ body: (UnsafeBufferPointer<Float>) -> R) -> R {
    guard let core else { return body(UnsafeBufferPointer(start: nil, count: 0)) }
    var length: Int32 = 0
    let pointer = kc_chart_placeholder(core, time, &length)
    return body(UnsafeBufferPointer(start: pointer, count: Int(length)))
  }

  /// Ticks of the live domain the line eases toward.
  func liveTicks() -> [Double] {
    var values = [Double](repeating: 0, count: 64)
    let count = Int(kc_chart_ticks_of(frame.targetMin, frame.targetMax, config.gridTicks > 0 ? config.gridTicks : 4, &values, 64))
    return Array(values.prefix(Swift.min(count, 64)))
  }

  func value(series: Int, index: Int) -> Double {
    guard let core else { return .nan }
    return kc_chart_value(core, Int32(series), Int64(index))
  }

  func unitX(_ index: Int, _ view: KCView) -> Double {
    (Double(index) - view.start) / view.span
  }

  func unitY(_ value: Double, _ view: KCView) -> Double {
    ChartSamples.unitY(value, min: view.min, max: view.max)
  }

  /// Unit y in min…max, in halves so a domain near the limits of a double stays finite.
  static func unitY(_ value: Double, min: Double, max: Double) -> Double {
    let half = max / 2 - min / 2
    return half > 0 && half.isFinite ? 1 - (value / 2 - min / 2) / half : 0.5
  }

  func nearest(_ view: KCView, unitX: Double) -> Int {
    guard let core else { return -1 }
    var raw = view
    return Int(kc_chart_nearest(core, &raw, unitX))
  }

  /// The ticks of the data's domain.
  func ticks() -> [Double] {
    guard let core else { return [] }
    var values = [Double](repeating: 0, count: 64)
    let count = Int(kc_chart_ticks(core, &values, 64))
    return Array(values.prefix(Swift.min(count, 64)))
  }

  /// Builds one series for `view` and calls `body` with its path data in the unit square.
  func withPath<R>(series: Int, view: KCView, _ body: (UnsafeBufferPointer<Float>) -> R) -> R {
    guard let core else { return body(UnsafeBufferPointer(start: nil, count: 0)) }
    var raw = view
    var length: Int32 = 0
    let pointer = kc_chart_build(core, Int32(series), &raw, &length)
    return body(UnsafeBufferPointer(start: pointer, count: Int(length)))
  }

  /// The peak index and mean of each accessibility bin over the kept samples of the first series.
  func bins() -> (peaks: [Int], means: [Double]) {
    let count = config.accessibilityBins
    guard let core, count > 0, !isEmpty else { return ([], []) }
    if binsRevision == revision { return (binPeaks, binMeans) }
    var summaries = [Double](repeating: .nan, count: count * 3)
    var indexes = [Int64](repeating: 0, count: count)
    let made = Int(kc_chart_bins(core, 0, Int64(firstIndex), Int64(lastIndex), Int32(count), &summaries, &indexes))
    binPeaks = indexes.prefix(made).map { Int($0) }
    binMeans = (0..<made).map { summaries[$0 * 3 + 2] }
    binsRevision = revision
    return (binPeaks, binMeans)
  }

  /// min, max, mean and peak index of `count` equal ranges of the kept samples of a series.
  func summary(series: Int, count: Int) -> [Double] {
    guard let core, count > 0, !isEmpty else { return [] }
    var summaries = [Double](repeating: .nan, count: count * 3)
    var indexes = [Int64](repeating: 0, count: count)
    let made = Int(kc_chart_bins(core, Int32(series), Int64(firstIndex), Int64(lastIndex), Int32(count), &summaries, &indexes))
    return (0..<made).flatMap { [summaries[$0 * 3], summaries[$0 * 3 + 1], summaries[$0 * 3 + 2], Double(indexes[$0])] }
  }

  /// The bin a sample index falls in, the same equal split the core makes.
  func bin(of index: Int) -> Int {
    let count = config.accessibilityBins
    let total = self.count
    guard count > 0, total > 0 else { return -1 }
    let bins = Swift.min(count, total)
    let offset = index - firstIndex
    guard offset >= 0, offset < total else { return -1 }
    // Bin b covers [b * total / bins, (b + 1) * total / bins).
    var bin = Swift.min(bins - 1, offset * bins / total)
    while bin > 0, offset < bin * total / bins { bin -= 1 }
    while bin < bins - 1, offset >= (bin + 1) * total / bins { bin += 1 }
    return bin
  }

  /// Core Graphics paths of encoded path data scaled to `size`; the area closes each run to `baseline`.
  static func paths(_ data: UnsafeBufferPointer<Float>, size: CGSize, baseline: CGFloat?) -> (CGPath, CGPath?) {
    let line = CGMutablePath()
    let area = baseline == nil ? nil : CGMutablePath()
    let w = size.width
    let h = size.height
    let floor = (baseline ?? 1) * h
    var runStart: CGPoint?
    var last = CGPoint.zero
    func close() {
      guard let area, let start = runStart else { return }
      area.addLine(to: CGPoint(x: last.x, y: floor))
      area.addLine(to: CGPoint(x: start.x, y: floor))
      area.closeSubpath()
      runStart = nil
    }
    var index = 0
    let end = data.count
    while index < end {
      let command = data[index]
      if command == 0 {
        guard index + 2 < end else { break }
        close()
        let point = CGPoint(x: CGFloat(data[index + 1]) * w, y: CGFloat(data[index + 2]) * h)
        line.move(to: point)
        area?.move(to: point)
        runStart = point
        last = point
        index += 3
      } else if command == 2 {
        guard index + 2 < end else { break }
        last = CGPoint(x: CGFloat(data[index + 1]) * w, y: CGFloat(data[index + 2]) * h)
        line.addLine(to: last)
        area?.addLine(to: last)
        index += 3
      } else {
        guard index + 6 < end else { break }
        let c1 = CGPoint(x: CGFloat(data[index + 1]) * w, y: CGFloat(data[index + 2]) * h)
        let c2 = CGPoint(x: CGFloat(data[index + 3]) * w, y: CGFloat(data[index + 4]) * h)
        last = CGPoint(x: CGFloat(data[index + 5]) * w, y: CGFloat(data[index + 6]) * h)
        line.addCurve(to: last, control1: c1, control2: c2)
        area?.addCurve(to: last, control1: c1, control2: c2)
        index += 7
      }
    }
    close()
    return (line, area)
  }

  /// Whether two encoded paths have the same commands, so Core Animation can morph one into the other.
  static func compatible(_ a: [Float], _ b: UnsafeBufferPointer<Float>) -> Bool {
    guard a.count == b.count else { return false }
    var index = 0
    while index < a.count {
      if a[index] != b[index] { return false }
      index += a[index] == 1 ? 7 : 3
    }
    return true
  }
}
