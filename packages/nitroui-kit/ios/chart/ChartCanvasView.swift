internal import Accessibility
internal import KitChartCore
internal import UIKit

/// Everything the chart host draws, in the unit square, as JavaScript computed it.
struct ChartModel {
  var mark = "line"
  var paths: [Double] = []
  var pathOffsets: [Double] = []
  var areaFill = 0
  var areaOpacity = 0.24
  var baseline = 1.0
  var strokeWidth: CGFloat = 2
  var seriesDashes: [Double] = []
  var pointX: [Double] = []
  var pointY: [Double] = []
  var markers: [Double] = []
  var endDot = false
  var pulse = false
  var shift = 0.0
  var shiftDuration = 0.0
  var bars: [Double] = []
  var vertical = true
  var barRadius: CGFloat = 6
  /// Continuous (squircle) corners instead of circular ones.
  var squircle = false
  var slots: [Double] = []
  var segments: [Double] = []
  var ringThickness: CGFloat = 14
  var ringGap: CGFloat = 3
  var ringSweep = 1.0
  var gridY: [Double] = []
  var gridX: [Double] = []
  var references: [Double] = []
  var bands: [Double] = []
  var seriesColors: [UIColor] = []

  var seriesCount: Int { max(pathOffsets.count - 1, 0) }
  var pointCount: Int { pointX.count }

  func path(of series: Int) -> ArraySlice<Double> {
    guard series + 1 < pathOffsets.count else { return [] }
    let start = max(0, min(Int(pathOffsets[series]), paths.count))
    let end = max(start, min(Int(pathOffsets[series + 1]), paths.count))
    return paths[start..<end]
  }

  func color(_ index: Int) -> UIColor {
    guard !seriesColors.isEmpty else { return .label }
    return seriesColors[((index % seriesColors.count) + seriesColors.count) % seriesColors.count]
  }

  func y(series: Int, index: Int) -> Double {
    let at = series * pointCount + index
    return at >= 0 && at < pointY.count ? pointY[at] : .nan
  }
}

/// One series of a line chart: the stroke and, under it, a fill masked to the area shape.
final class LineSeriesLayers {
  let line = CAShapeLayer()
  let area = CAShapeLayer()
  let fill = CAGradientLayer()

  init() {
    line.fillColor = nil
    line.lineCap = .round
    line.lineJoin = .round
    area.fillColor = UIColor.black.cgColor
    fill.mask = area
  }

  func remove() {
    line.removeFromSuperlayer()
    fill.removeFromSuperlayer()
  }
}

/// The native drawing surface of every chart family. Layers, not `draw(_:)`, so Core Animation owns
/// the motion: entry (a left-to-right reveal, bars growing in turn, a ring sweeping open), morphs
/// between data sets from what is on screen, and the live slide.
final class ChartCanvasView: UIView, UIGestureRecognizerDelegate, AXChart {
  var model = ChartModel()
  var onSelect: ((Int, CGFloat, String) -> Void)?

  // Motion.
  var animateEntry = true
  var revealDuration: CFTimeInterval = 0.9
  var changeDuration: CFTimeInterval = 0.45
  var stagger: CFTimeInterval = 0.04
  var reducedMotion = false {
    didSet {
      guard reducedMotion != oldValue else { return }
      samples.configureLive(samples.settings, snap: reducedMotion)
      guard reducedMotion else { return }
      finishAnimations()
      syncClock()
    }
  }

  // Colors.
  var trackColor = UIColor.secondarySystemFill
  var gridColor = UIColor.separator
  var referenceColor = UIColor.secondaryLabel
  var bandColor = UIColor.secondarySystemFill
  var crosshairColor = UIColor.secondaryLabel
  var haloColor = UIColor.systemBackground

  // Samples: data the host keeps in the shared core (`source: "samples"`).
  var source = "geometry"
  let samples = ChartSamples()
  /// The latest path data of each sample series, to tell whether a change can morph.
  private var sampleShown: [[Float]] = []
  private var clock: CADisplayLink?
  private var clockTime: CFTimeInterval = 0
  /// A line drawn from samples, not from geometry arrays.
  var samplesMode: Bool { source == "samples" && model.mark != "bar" && model.mark != "ring" }
  /// A live line: scrolled by the chart clock, its tip drawn by `live`.
  var liveMode: Bool { samplesMode && samples.config.live }

  // A live line's tip, guides and scrub.
  private let live = LiveOverlay()
  private(set) var liveStyle = LiveStyle()
  /// Points right of the head kept free for the badge or the arrows; eases when it changes.
  private var headInset: CGFloat = 12
  /// The finger's x while it scrubs a live line.
  private var liveScrubX: CGFloat?
  private var liveScrubPoint: CGPoint?
  private var liveScrubWasOn = false
  /// Sends the scrub's time, value and phase to JavaScript.
  var onScrub: ((Double, Double, String) -> Void)?
  private var lastScrubEmit: CFTimeInterval = 0

  // Polish.
  /// Opacity of the line right of the crosshair while scrubbing.
  var scrubFade: Float = 1
  /// Points over which the line's left edge fades in.
  var edgeFade: CGFloat = 0 { didSet { if edgeFade != oldValue { updatePlotMask() } } }
  private var hiddenSeries: [Bool] = []
  /// Dash length of the grid lines; 0 draws them solid.
  var gridDash: CGFloat = 0
  /// Seconds between scrub `move` events to JavaScript.
  var selectInterval: CFTimeInterval = 0
  private var lastEmit: CFTimeInterval = 0
  private var pendingEmit: (Int, CGFloat, String)?
  private var emitScheduled = false

  // Selection.
  var interaction = "none" { didSet { configureGestures() } }
  var dimOpacity: Float = 0.35
  private(set) var selected = -1
  private var requestedSelection = -1
  private var touching = false
  private weak var tracker: UIGestureRecognizer?
  private let haptics = UISelectionFeedbackGenerator()

  // Accessibility, localized by the app.
  var spokenLabel = ""
  var summary = ""
  var pointLabels: [String] = []
  var seriesNames: [String] = []
  var categoryLabels: [String] = []
  var values: [Double] = []
  var valueMin = 0.0
  var valueMax = 1.0

  // Layers, back to front.
  private let bandLayer = CAShapeLayer()
  private let gridLayer = CAShapeLayer()
  /// Holds the plot and carries the fade mask (edge fade, the dimmed part right of the crosshair).
  private let fader = CALayer()
  private let fadeMask = CAGradientLayer()
  private let plot = CALayer()
  private let reveal = CALayer()
  private var series: [LineSeriesLayers] = []
  private var barLayers: [CAShapeLayer] = []
  private let ringTrack = CAShapeLayer()
  private var ringLayers: [CAShapeLayer] = []
  private let referenceLayer = CAShapeLayer()
  private let crosshair = CAShapeLayer()
  /// Fades the crosshair out toward the top and bottom edges.
  private let crosshairFade = CAGradientLayer()
  private var dots: [CAShapeLayer] = []
  private var markerLayers: [CAShapeLayer] = []
  private let endDot = CAShapeLayer()
  private let endPulse = CAShapeLayer()

  private var drawnModel: ChartModel?
  private var drawnSize = CGSize.zero
  private var pendingEntry = true
  private var pendingChange = false

  private var displayScale: CGFloat {
    let scale = traitCollection.displayScale
    return scale > 0 ? scale : 2
  }

  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(handleTrack(_:)))
  private lazy var hold = UILongPressGestureRecognizer(target: self, action: #selector(handleTrack(_:)))
  private lazy var tap = UITapGestureRecognizer(target: self, action: #selector(handleTap(_:)))

  override init(frame: CGRect) {
    super.init(frame: frame)
    isAccessibilityElement = true
    clipsToBounds = false
    for shape in [bandLayer, gridLayer, referenceLayer, crosshair, ringTrack, endDot, endPulse] {
      shape.fillColor = nil
      shape.contentsScale = displayScale
    }
    gridLayer.lineWidth = 1 / displayScale
    referenceLayer.lineWidth = 1
    referenceLayer.lineDashPattern = [4, 4]
    crosshair.lineWidth = 1
    crosshair.opacity = 0
    crosshairFade.colors = [UIColor.clear.cgColor, UIColor.black.cgColor, UIColor.black.cgColor, UIColor.clear.cgColor]
    crosshairFade.locations = [0, 0.12, 0.88, 1]
    crosshair.mask = crosshairFade
    ringTrack.lineCap = .round
    reveal.backgroundColor = UIColor.black.cgColor
    reveal.anchorPoint = CGPoint(x: 0, y: 0.5)
    layer.addSublayer(bandLayer)
    layer.addSublayer(gridLayer)
    layer.addSublayer(ringTrack)
    fader.addSublayer(plot)
    fadeMask.startPoint = CGPoint(x: 0, y: 0.5)
    fadeMask.endPoint = CGPoint(x: 1, y: 0.5)
    layer.addSublayer(fader)
    layer.addSublayer(referenceLayer)
    layer.addSublayer(crosshair)
    layer.addSublayer(endPulse)
    layer.addSublayer(endDot)
    layer.addSublayer(live.layer)
    live.setScale(displayScale)
    live.placeholderPath = { [weak self] time in
      guard let self else { return nil }
      return self.samples.withPlaceholder(time: time) { ChartSamples.paths($0, size: self.bounds.size, baseline: nil).0 }
    }
    hold.minimumPressDuration = 0.18
    hold.allowableMovement = 12
    for recognizer in [pan, hold, tap] as [UIGestureRecognizer] {
      recognizer.delegate = self
      recognizer.isEnabled = false
    }
    attachRecognizers(to: self)
  }

  /// The tooltip, labels and center text sit above the chart in the same container. The
  /// recognizers live on that container, so a finger on an overlay still scrubs the chart.
  private weak var touchHost: UIView?

  private func attachRecognizers(to host: UIView) {
    guard host !== touchHost else { return }
    for recognizer in [pan, hold, tap] as [UIGestureRecognizer] {
      recognizer.view?.removeGestureRecognizer(recognizer)
      host.addGestureRecognizer(recognizer)
    }
    touchHost = host
  }

  override func didMoveToSuperview() {
    super.didMoveToSuperview()
    attachRecognizers(to: superview ?? self)
  }

  /// Only touches that start on the chart itself, not elsewhere in the container.
  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    bounds.insetBy(dx: -8, dy: -8).contains(touch.location(in: self))
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("ChartCanvasView is created in code.")
  }

  // MARK: Applying the model

  /// A new revision of the geometry. It draws on the next layout pass with real bounds.
  func apply(_ next: ChartModel) {
    model = next
    configureGestures()
    if drawnModel != nil { pendingChange = true }
    setNeedsLayout()
  }

  func applySelection(_ index: Int) {
    requestedSelection = index
    guard !touching else { return }
    select(index, animated: true)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.width > 0, bounds.height > 0 else { return }
    let resized = bounds.size != drawnSize
    if pendingEntry {
      // Wait for a window so the reveal plays where someone can see it.
      guard window != nil else { return }
      pendingEntry = false
      pendingChange = false
      render(transition: animateEntry && !reducedMotion ? .entry : .none)
    } else if pendingChange {
      pendingChange = false
      render(transition: reducedMotion || resized ? .none : .change)
    } else if resized {
      render(transition: .none)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil, pendingEntry { setNeedsLayout() }
    syncPulse()
    syncClock()
  }

  private enum Transition { case none, entry, change }

  private func render(transition: Transition) {
    let size = bounds.size
    let previous = drawnModel
    let previousSize = drawnSize
    drawnModel = model
    drawnSize = size
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for layer in [bandLayer, gridLayer, referenceLayer, crosshair, ringTrack, fader, plot] {
      layer.frame = bounds
    }
    crosshairFade.frame = bounds
    if !liveMode { plot.opacity = 1 }
    updatePlotMask()
    drawGuides(size)
    switch model.mark {
    case "bar":
      clearLines()
      clearRing()
      drawBars(size, previous: previous, transition: transition)
    case "ring":
      clearLines()
      clearBars()
      drawRing(size, previous: previous, transition: transition)
    default:
      clearBars()
      clearRing()
      if liveMode {
        drawLive()
      } else if samplesMode {
        drawSampleLines(size, previousSize: previousSize, transition: transition)
      } else {
        sampleShown.removeAll()
        drawLines(size, previous: previous, previousSize: previousSize, transition: transition)
      }
    }
    CATransaction.commit()
    select(touching ? selected : requestedSelection, animated: false, force: true)
    updateAccessibility()
    // After this run loop's Core Animation commit: when the frame with the new data left the app.
    DispatchQueue.main.async { [weak self] in self?.lastDrawAt = CACurrentMediaTime() }
  }

  /// When the latest draw reached Core Animation, for the benchmarks.
  private(set) var lastDrawAt: CFTimeInterval = 0

  private func finishAnimations() {
    for layer in [plot, reveal, crosshair, endDot, endPulse] { layer.removeAllAnimations() }
    for entry in series {
      entry.line.removeAllAnimations()
      entry.area.removeAllAnimations()
    }
    for bar in barLayers { bar.removeAllAnimations() }
    for ring in ringLayers { ring.removeAllAnimations() }
    plot.mask = nil
    syncPulse()
  }

  // MARK: Guides

  private func drawGuides(_ size: CGSize) {
    gridLayer.opacity = liveMode ? (samples.frame.hasHead == 0 ? 0 : Float(samples.frame.dataOpacity)) : 1
    let grid = CGMutablePath()
    for y in liveMode ? liveGridY() : samplesMode && samples.config.gridTicks > 0 ? sampleGridY() : model.gridY {
      let at = (y * size.height).rounded() + 0.5 / displayScale
      grid.move(to: CGPoint(x: 0, y: at))
      grid.addLine(to: CGPoint(x: size.width, y: at))
    }
    for x in model.gridX {
      grid.move(to: CGPoint(x: x * size.width, y: 0))
      grid.addLine(to: CGPoint(x: x * size.width, y: size.height))
    }
    gridLayer.path = grid
    gridLayer.strokeColor = gridColor.cgColor
    gridLayer.lineDashPattern = gridDash > 0 ? [NSNumber(value: Double(gridDash)), NSNumber(value: Double(gridDash))] : nil

    let references = CGMutablePath()
    for value in model.references {
      if model.vertical || model.mark != "bar" {
        references.move(to: CGPoint(x: 0, y: value * size.height))
        references.addLine(to: CGPoint(x: size.width, y: value * size.height))
      } else {
        references.move(to: CGPoint(x: value * size.width, y: 0))
        references.addLine(to: CGPoint(x: value * size.width, y: size.height))
      }
    }
    referenceLayer.path = references
    referenceLayer.strokeColor = referenceColor.cgColor

    let bands = CGMutablePath()
    var index = 0
    while index + 1 < model.bands.count {
      let a = model.bands[index]
      let b = model.bands[index + 1]
      if model.vertical || model.mark != "bar" {
        bands.addRect(CGRect(x: 0, y: min(a, b) * size.height, width: size.width, height: abs(b - a) * size.height))
      } else {
        bands.addRect(CGRect(x: min(a, b) * size.width, y: 0, width: abs(b - a) * size.width, height: size.height))
      }
      index += 2
    }
    bandLayer.path = bands
    bandLayer.fillColor = bandColor.cgColor
  }

  // MARK: Lines

  private func clearLines() {
    for entry in series { entry.remove() }
    series.removeAll()
    for marker in markerLayers { marker.removeFromSuperlayer() }
    markerLayers.removeAll()
    endDot.path = nil
    endPulse.path = nil
    plot.transform = CATransform3DIdentity
  }

  private func drawLines(_ size: CGSize, previous: ChartModel?, previousSize: CGSize, transition: Transition) {
    let count = model.seriesCount
    while series.count > count { series.removeLast().remove() }
    while series.count < count {
      let entry = LineSeriesLayers()
      plot.addSublayer(entry.fill)
      plot.addSublayer(entry.line)
      series.append(entry)
    }
    // A live chart clips to its plot so the slide brings new values in from the edge.
    plot.masksToBounds = model.shiftDuration > 0
    let sliding = transition == .change && model.shift > 0 && model.shiftDuration > 0 && model.pointX.count > 1
    for (index, entry) in series.enumerated() {
      let data = model.path(of: index)
      let color = model.color(index)
      let line = ChartGeometry.linePath(data, size: size)
      entry.line.frame = bounds
      entry.fill.frame = bounds
      entry.area.frame = bounds
      entry.line.strokeColor = color.cgColor
      entry.line.lineWidth = model.strokeWidth
      entry.line.lineDashPattern = index < model.seriesDashes.count && model.seriesDashes[index] == 1 ? [5, 4] : nil
      let fills = model.areaFill > 0
      entry.fill.isHidden = !fills
      let top = color.withAlphaComponent(CGFloat(model.areaOpacity)).cgColor
      let bottom = color.withAlphaComponent(model.areaFill == 2 ? CGFloat(model.areaOpacity) : 0).cgColor
      entry.fill.colors = [top, bottom]
      entry.fill.startPoint = CGPoint(x: 0.5, y: 0)
      entry.fill.endPoint = CGPoint(x: 0.5, y: 1)
      let area = fills ? ChartGeometry.areaPath(data, baseline: model.baseline, size: size) : nil

      let old = previous.map { $0.path(of: index) } ?? []
      let morph = transition == .change && !sliding && previousSize == size && ChartGeometry.compatible(old, data)
      if morph {
        morphPath(entry.line, to: line)
        if let area { morphPath(entry.area, to: area) } else { entry.area.path = nil }
      } else {
        entry.line.removeAnimation(forKey: "path")
        entry.area.removeAnimation(forKey: "path")
        entry.line.path = line
        entry.area.path = area
        if transition == .change, !sliding {
          // A different number of points cannot morph; let the new line fade in instead.
          fade(entry.line)
          fade(entry.fill)
        }
      }
    }
    if sliding { slide(size) }
    if transition == .entry { playReveal() }
    drawMarkers(size)
    drawEndDot(size, transition: transition, sliding: sliding)
  }

  private func morphPath(_ shape: CAShapeLayer, to path: CGPath) {
    let from = shape.presentation()?.path ?? shape.path
    shape.removeAnimation(forKey: "path")
    shape.path = path
    guard let from else { return }
    let animation = CABasicAnimation(keyPath: "path")
    animation.fromValue = from
    animation.toValue = path
    animation.duration = changeDuration
    animation.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0, 0, 1)
    shape.add(animation, forKey: "path")
  }

  private func fade(_ layer: CALayer) {
    let animation = CABasicAnimation(keyPath: "opacity")
    animation.fromValue = 0
    animation.toValue = 1
    animation.duration = changeDuration
    layer.add(animation, forKey: "fade")
  }

  /// The left-to-right reveal of a new line and its fill, as one mask over the plot.
  private func playReveal() {
    reveal.removeAllAnimations()
    // Wider and taller than the plot so round caps and the stroke at the edges are not cut.
    let width = bounds.width + model.strokeWidth * 4
    reveal.bounds = CGRect(x: 0, y: 0, width: width, height: bounds.height + 40)
    reveal.position = CGPoint(x: -model.strokeWidth * 2, y: bounds.midY)
    plot.mask = reveal
    CATransaction.setCompletionBlock { [weak self] in
      guard let self, self.reveal.animation(forKey: "reveal") == nil else { return }
      self.plot.mask = nil
    }
    let animation = CABasicAnimation(keyPath: "bounds.size.width")
    animation.fromValue = 0
    animation.toValue = width
    animation.duration = revealDuration
    animation.timingFunction = CAMediaTimingFunction(controlPoints: 0.65, 0, 0.35, 1)
    reveal.add(animation, forKey: "reveal")
    // The end dot lands after the line reaches it.
    endDot.opacity = 0
    let dot = CABasicAnimation(keyPath: "opacity")
    dot.fromValue = 0
    dot.toValue = 1
    dot.beginTime = CACurrentMediaTime() + revealDuration * 0.85
    dot.duration = 0.2
    dot.fillMode = .backwards
    endDot.add(dot, forKey: "appear")
    endDot.opacity = 1
  }

  /// The live slide: the new path lands shifted right by the appended slots and glides back.
  private func slide(_ size: CGSize) {
    let slot = (model.pointX[1] - model.pointX[0]) * Double(size.width)
    let distance = CGFloat(model.shift * slot)
    let current = (plot.presentation()?.value(forKeyPath: "transform.translation.x") as? CGFloat) ?? 0
    plot.removeAnimation(forKey: "slide")
    let animation = CABasicAnimation(keyPath: "transform.translation.x")
    animation.fromValue = distance + current
    animation.toValue = 0
    animation.duration = model.shiftDuration
    animation.timingFunction = CAMediaTimingFunction(name: .linear)
    plot.add(animation, forKey: "slide")
  }

  private func drawMarkers(_ size: CGSize) {
    for marker in markerLayers { marker.removeFromSuperlayer() }
    markerLayers.removeAll()
    var index = 0
    while index + 1 < model.markers.count {
      let series = Int(model.markers[index])
      let point = Int(model.markers[index + 1])
      index += 2
      let y = model.y(series: series, index: point)
      guard point >= 0, point < model.pointX.count, y.isFinite else { continue }
      let center = CGPoint(x: model.pointX[point] * size.width, y: y * size.height)
      let dot = CAShapeLayer()
      dot.path = UIBezierPath(arcCenter: center, radius: 4.5, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
      dot.fillColor = model.color(series).cgColor
      dot.strokeColor = haloColor.cgColor
      dot.lineWidth = 2
      plot.addSublayer(dot)
      markerLayers.append(dot)
    }
  }

  private func lastPoint(_ size: CGSize) -> CGPoint? {
    guard model.endDot, model.pointCount > 0 else { return nil }
    for index in stride(from: model.pointCount - 1, through: 0, by: -1) {
      let y = model.y(series: 0, index: index)
      if y.isFinite { return CGPoint(x: model.pointX[index] * size.width, y: y * size.height) }
    }
    return nil
  }

  private func drawEndDot(_ size: CGSize, transition: Transition, sliding: Bool) {
    guard let point = lastPoint(size) else {
      endDot.path = nil
      endPulse.path = nil
      return
    }
    let radius: CGFloat = 4
    let dotPath = UIBezierPath(arcCenter: .zero, radius: radius, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
    endDot.path = dotPath
    endDot.fillColor = model.color(0).cgColor
    endDot.strokeColor = haloColor.cgColor
    endDot.lineWidth = 2
    endPulse.path = dotPath
    endPulse.fillColor = model.color(0).withAlphaComponent(0.35).cgColor
    endDot.frame = CGRect(origin: .zero, size: .zero)
    endPulse.frame = CGRect(origin: .zero, size: .zero)
    let from = endDot.presentation()?.position ?? endDot.position
    endDot.position = point
    endPulse.position = point
    if transition == .change, !reducedMotion {
      let move = CABasicAnimation(keyPath: "position")
      move.fromValue = NSValue(cgPoint: from)
      move.toValue = NSValue(cgPoint: point)
      move.duration = sliding ? model.shiftDuration : changeDuration
      move.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0, 0, 1)
      endDot.add(move, forKey: "move")
      endPulse.add(move, forKey: "move")
    }
    syncPulse()
  }

  private func syncPulse() {
    let running = model.pulse && model.endDot && !reducedMotion && window != nil && endDot.path != nil && !liveMode
    endPulse.isHidden = !running
    guard running else {
      endPulse.removeAnimation(forKey: "pulse")
      return
    }
    guard endPulse.animation(forKey: "pulse") == nil else { return }
    let grow = CABasicAnimation(keyPath: "transform.scale")
    grow.fromValue = 1
    grow.toValue = 3.2
    let fadeOut = CABasicAnimation(keyPath: "opacity")
    fadeOut.fromValue = 0.9
    fadeOut.toValue = 0
    let group = CAAnimationGroup()
    group.animations = [grow, fadeOut]
    group.duration = 1.6
    group.repeatCount = .infinity
    group.timingFunction = CAMediaTimingFunction(name: .easeOut)
    group.isRemovedOnCompletion = false
    endPulse.add(group, forKey: "pulse")
  }


  // MARK: Samples

  func configureSamples(_ config: SamplesConfig, handle: Double) {
    guard samples.configure(config, handle: handle), drawnModel != nil else { return }
    pendingChange = true
    setNeedsLayout()
  }

  /// The store replaced (`appended` -1) or appended to a series.
  func samplesChanged(series: Int, appended: Int) {
    samples.changed(series: series, appended: appended)
    guard liveMode, drawnModel != nil, !pendingEntry else {
      if drawnModel != nil { pendingChange = true }
      setNeedsLayout()
      return
    }
    // A live line moves on its clock; a stopped one (paused, settled) draws this change now.
    syncClock()
    if clock == nil { drawLiveFrame() }
  }

  /// How a live line moves and what it draws around its tip.
  func configureLive(_ settings: LiveSettings, style: LiveStyle) {
    let restyled = style != liveStyle
    let retimed = settings != samples.settings
    liveStyle = style
    samples.configureLive(settings, snap: reducedMotion)
    guard liveMode, drawnModel != nil else { return }
    if retimed {
      samples.stepLive(ChartSamples.now)
      drawLiveFrame()
    }
    syncClock()
    if restyled, !retimed, clock == nil { drawLiveFrame() }
  }

  /// The scrub label from JavaScript.
  func setScrubLabel(_ text: String) {
    live.setScrubLabel(text)
  }

  private func sampleGridY() -> [Double] {
    guard samples.config.gridTicks > 0 else { return [] }
    let view = samples.view(pixels: 1)
    return samples.ticks().map { samples.unitY($0, view) }.filter { $0 >= -0.001 && $0 <= 1.001 }
  }

  /// Grid lines on the ticks of the domain the live line eases toward, placed in the shown one, so
  /// they glide while it eases.
  private func liveGridY() -> [Double] {
    guard samples.config.gridTicks > 0 else { return [] }
    return samples.liveTicks()
      .map { ChartSamples.unitY($0, min: samples.shownMin, max: samples.shownMax) }
      .filter { $0 >= -0.001 && $0 <= 1.001 }
  }

  private func styleSeries(_ entry: LineSeriesLayers, _ index: Int) {
    let color = model.color(index)
    entry.line.frame = bounds
    entry.fill.frame = bounds
    entry.area.frame = bounds
    entry.line.strokeColor = color.cgColor
    entry.line.lineWidth = model.strokeWidth
    entry.line.lineDashPattern = index < model.seriesDashes.count && model.seriesDashes[index] == 1 ? [5, 4] : nil
    entry.fill.isHidden = model.areaFill == 0
    let top = color.withAlphaComponent(CGFloat(model.areaOpacity)).cgColor
    let bottom = color.withAlphaComponent(model.areaFill == 2 ? CGFloat(model.areaOpacity) : 0).cgColor
    entry.fill.colors = [top, bottom]
    entry.fill.startPoint = CGPoint(x: 0.5, y: 0)
    entry.fill.endPoint = CGPoint(x: 0.5, y: 1)
    let shown: Float = index < hiddenSeries.count && hiddenSeries[index] ? 0 : 1
    entry.line.opacity = shown
    entry.fill.opacity = shown
  }

  private func ensureSeriesLayers(_ count: Int) {
    while series.count > count { series.removeLast().remove() }
    while series.count < count {
      let entry = LineSeriesLayers()
      plot.addSublayer(entry.fill)
      plot.addSublayer(entry.line)
      series.append(entry)
    }
  }

  /// A still series of samples: built once per change, morphing when the shape allows.
  private func drawSampleLines(_ size: CGSize, previousSize: CGSize, transition: Transition) {
    let count = samples.config.seriesCount
    ensureSeriesLayers(count)
    plot.masksToBounds = true
    plot.transform = CATransform3DIdentity
    let view = samples.view(pixels: Double(size.width * displayScale))
    let morphable = transition == .change && previousSize == size
    if sampleShown.count != count { sampleShown = Array(repeating: [], count: count) }
    let fills = model.areaFill > 0
    for (index, entry) in series.enumerated() {
      styleSeries(entry, index)
      samples.withPath(series: index, view: view) { data in
        let (line, area) = ChartSamples.paths(data, size: size, baseline: fills ? CGFloat(model.baseline) : nil)
        if morphable, ChartSamples.compatible(sampleShown[index], data) {
          morphPath(entry.line, to: line)
          if let area { morphPath(entry.area, to: area) } else { entry.area.path = nil }
        } else {
          entry.line.removeAnimation(forKey: "path")
          entry.area.removeAnimation(forKey: "path")
          entry.line.path = line
          entry.area.path = area
          if transition == .change {
            fade(entry.line)
            fade(entry.fill)
          }
        }
        sampleShown[index] = Array(data)
      }
    }
    if transition == .entry { playReveal() }
    for marker in markerLayers { marker.removeFromSuperlayer() }
    markerLayers.removeAll()
    endDot.path = nil
    endPulse.path = nil
    syncPulse()
  }

  // MARK: Live line

  /// A live line after a layout or a new revision: the layers styled, then one frame.
  private func drawLive() {
    ensureSeriesLayers(samples.config.seriesCount)
    plot.masksToBounds = true
    plot.transform = CATransform3DIdentity
    for (index, entry) in series.enumerated() {
      styleSeries(entry, index)
      entry.line.actions = LiveOverlay.still
      entry.area.actions = LiveOverlay.still
    }
    sampleShown.removeAll()
    for marker in markerLayers { marker.removeFromSuperlayer() }
    markerLayers.removeAll()
    endDot.path = nil
    endPulse.path = nil
    syncPulse()
    plot.mask = nil
    samples.stepLive(ChartSamples.now)
    drawLiveFrame(dt: 0)
    syncClock()
  }

  /// The head's unit x: the plot's right edge less the room for the badge or the arrows.
  private var headX: Double {
    let width = max(bounds.width, 1)
    return Double(max(width - headInset, width * 0.5) / width)
  }

  /// One frame of a live line, from the latest core step: each series' path ends at its head, and
  /// the overlay places the dot, ring, arrows and badge at those same heads in this transaction.
  private func drawLiveFrame(dt: Double = 0) {
    guard liveMode, drawnModel != nil, bounds.width > 0, bounds.height > 0 else { return }
    let size = bounds.size
    let target = live.headInset(liveStyle)
    headInset = dt > 0 && !reducedMotion ? headInset + (target - headInset) * CGFloat(1 - pow(0.8, min(dt, 0.05) * 60)) : target
    if abs(headInset - target) < 0.25 { headInset = target }
    let frame = samples.frame
    let headX = self.headX
    let pixels = Double(size.width * displayScale)
    let fills = model.areaFill > 0
    let empty = frame.hasHead == 0
    var heads: [CGPoint?] = []
    var colors: [UIColor] = []
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    plot.opacity = Float(frame.dataOpacity)
    for (index, entry) in series.enumerated() {
      let base = model.color(index)
      let color = index == 0 && liveStyle.tintLine
        ? LiveOverlay.mix(base, frame.tint >= 0 ? liveStyle.positiveColor : liveStyle.negativeColor, CGFloat(abs(frame.tint)))
        : base
      colors.append(base)
      entry.line.strokeColor = color.cgColor
      samples.withLivePath(series: index, headX: headX, pixels: pixels) { data, head in
        let (line, area) = ChartSamples.paths(data, size: size, baseline: fills ? CGFloat(model.baseline) : nil)
        entry.line.path = line
        entry.area.path = area
        // The same numbers the path ends on, scaled the same way.
        heads.append(head.map { CGPoint(x: $0.x * size.width, y: $0.y * size.height) })
      }
    }
    drawGuides(size)
    var scrubPoint: CGPoint?
    if let x = liveScrubX, !empty {
      let unitX = Double(x / size.width)
      for index in series.indices where !isHidden(index) {
        guard let hit = samples.liveScrub(unitX: unitX, headX: headX, series: index) else { continue }
        scrubPoint = CGPoint(x: min(x, CGFloat(headX) * size.width), y: CGFloat(hit.unitY) * size.height)
        emitScrub(hit.time, hit.value, liveScrubWasOn ? "move" : "begin")
        liveScrubWasOn = true
        break
      }
    }
    liveScrubPoint = scrubPoint
    live.update(
      frame,
      heads: heads,
      colors: colors,
      hidden: hiddenSeries,
      halo: haloColor,
      size: size,
      style: liveStyle,
      now: ChartSamples.now,
      scrub: scrubPoint,
      scrubColor: crosshairColor,
      reducedMotion: reducedMotion,
      dt: dt
    )
    CATransaction.commit()
    updatePlotMask()
  }

  /// Sends the scrub to JavaScript, at most once per `selectInterval` while moving.
  private func emitScrub(_ time: Double, _ value: Double, _ phase: String) {
    let now = CACurrentMediaTime()
    guard phase != "move" || now - lastScrubEmit >= selectInterval else { return }
    lastScrubEmit = now
    onScrub?(time, value, phase)
  }

  private func trackLive(_ point: CGPoint?, ended: Bool) {
    if ended {
      liveScrubX = nil
      if liveScrubWasOn {
        liveScrubWasOn = false
        onScrub?(.nan, .nan, "end")
      }
    } else if let point {
      if liveScrubX == nil {
        haptics.selectionChanged()
        haptics.prepare()
      }
      liveScrubX = min(max(point.x, 0), bounds.width)
    }
    syncClock()
    if clock == nil { drawLiveFrame() }
  }

  private func syncClock() {
    guard liveMode, window != nil, drawnModel != nil else {
      clock?.invalidate()
      clock = nil
      return
    }
    // A live line scrolls with the clock; only a paused one that has settled can stop.
    let frame = samples.frame
    let loading = frame.hasHead == 0 && liveStyle.placeholder == "loading" && !reducedMotion
    let needed = !(samples.settings.paused && frame.settling == 0 && liveScrubX == nil) || loading
    if needed, clock == nil {
      let link = CADisplayLink(target: ClockTarget(self), selector: #selector(ClockTarget.tick(_:)))
      link.add(to: .main, forMode: .common)
      clock = link
      clockTime = 0
    } else if !needed, let link = clock {
      link.invalidate()
      clock = nil
    }
    // 120 Hz while the head, the domain, the arrows or the ring move; the scroll alone is calm at 60.
    let busy = frame.settling != 0 || frame.pulse >= 0 || liveScrubX != nil || liveStyle.arrows
    let rate = busy ? CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120) : CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    if let link = clock {
      let current = link.preferredFrameRateRange
      if current.maximum != rate.maximum || current.minimum != rate.minimum || current.preferred != rate.preferred {
        link.preferredFrameRateRange = rate
      }
    }
  }

  fileprivate func tickClock(_ link: CADisplayLink) {
    let dt = clockTime > 0 ? min(link.targetTimestamp - clockTime, 0.1) : 1.0 / 60
    clockTime = link.targetTimestamp
    // The chart-clock time this frame will be on screen.
    samples.stepLive(ChartSamples.now + (link.targetTimestamp - CACurrentMediaTime()))
    drawLiveFrame(dt: dt)
    syncClock()
  }

  /// Measures every presented tip and pulse in physical pixels.
  func tipProbeSample() -> (heads: Int, dot: Double, ring: Double?) {
    var heads = 0
    var dot = 0.0
    var ring: Double?
    guard liveMode else { return (heads, dot, ring) }
    for (index, entry) in series.enumerated() {
      guard let tip = live.probe(series: index) else { continue }
      heads += 1
      let line = entry.line.presentation() ?? entry.line
      if let path = line.path, !path.isEmpty, line.opacity > 0 {
        dot = max(dot, Double(hypot(path.currentPoint.x - tip.dot.x, path.currentPoint.y - tip.dot.y) * displayScale))
      } else {
        dot = Double.greatestFiniteMagnitude
      }
      if let center = tip.ring {
        ring = max(ring ?? 0, Double(hypot(center.x - tip.dot.x, center.y - tip.dot.y) * displayScale))
      }
    }
    return (heads, dot, ring)
  }

  // MARK: Series visibility and the plot mask

  /// Hides or shows series with a short fade; geometry and the domain come from JavaScript.
  func setSeriesHidden(_ flags: [Bool]) {
    guard flags != hiddenSeries else { return }
    hiddenSeries = flags
    for (index, entry) in series.enumerated() {
      let target: Float = index < flags.count && flags[index] ? 0 : 1
      for layer in [entry.line, entry.fill] as [CALayer] {
        setOpacity(layer, target, animated: !reducedMotion && window != nil, duration: 0.25)
      }
    }
    if selected >= 0 { drawCrosshair(animated: false) }
  }

  private func isHidden(_ series: Int) -> Bool { series < hiddenSeries.count && hiddenSeries[series] }

  /// The fade mask over the plot: the left edge fading in, and while scrubbing a line the part
  /// right of the crosshair at `scrubFade`.
  private func updatePlotMask() {
    let width = bounds.width
    let edge = edgeFade > 0 && width > 0 ? min(edgeFade / width, 0.5) : 0
    var crossing: CGFloat?
    if liveMode, let point = liveScrubPoint, width > 0 {
      crossing = min(max(point.x / width, edge), 1)
    } else if scrubFade < 1, touching, selected >= 0, model.mark != "bar", model.mark != "ring", let x = unitPointX(selected) {
      crossing = min(max(CGFloat(x), edge), 1)
    }
    guard edge > 0 || crossing != nil || fader.mask != nil else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(crossing != nil || fader.mask == nil)
    CATransaction.setAnimationDuration(0.2)
    fadeMask.frame = bounds
    // Always five stops, so a release animates the dimmed part back instead of jumping.
    let cross = crossing ?? 1
    let dim = crossing == nil ? 1 : liveMode ? 0.35 : scrubFade
    let stops: [(CGFloat, Float)] = [(0, edge > 0 ? 0 : 1), (edge, 1), (cross, 1), (cross, dim), (1, dim)]
    let colors = stops.map { UIColor(white: 0, alpha: CGFloat($0.1)).cgColor }
    let locations = stops.map { NSNumber(value: Double($0.0)) }
    fadeMask.colors = colors
    fadeMask.locations = locations
    fader.mask = fadeMask
    CATransaction.commit()
  }

  // MARK: Bars

  private func clearBars() {
    for bar in barLayers { bar.removeFromSuperlayer() }
    barLayers.removeAll()
  }

  private func barCount(_ model: ChartModel) -> Int { model.bars.count / 7 }

  private func barShape(_ model: ChartModel, _ index: Int, _ size: CGSize, collapsed: Bool = false) -> CGPath {
    let base = index * 7
    let bars = model.bars
    let crossLength = model.vertical ? size.width : size.height
    let valueLength = model.vertical ? size.height : size.width
    let from = CGFloat(bars[base + 2]) * valueLength
    let to = collapsed ? from : CGFloat(bars[base + 3]) * valueLength
    return ChartGeometry.barPath(
      cross0: CGFloat(bars[base]) * crossLength,
      cross1: CGFloat(bars[base + 1]) * crossLength,
      from: from,
      to: to,
      radius: model.barRadius,
      corners: Int(bars[base + 6]),
      vertical: model.vertical,
      squircle: model.squircle
    )
  }

  private func drawBars(_ size: CGSize, previous: ChartModel?, transition: Transition) {
    let count = barCount(model)
    let oldCount = previous.map(barCount) ?? 0
    while barLayers.count > count { barLayers.removeLast().removeFromSuperlayer() }
    while barLayers.count < count {
      let bar = CAShapeLayer()
      plot.addSublayer(bar)
      barLayers.append(bar)
    }
    let categories = max(model.slots.count, 1)
    // Bars enter one category after another; the whole wave stays under about a third of a second.
    let step = categories > 1 ? min(stagger, 0.32 / Double(categories - 1)) : 0
    let now = CACurrentMediaTime()
    for (index, bar) in barLayers.enumerated() {
      let base = index * 7
      let target = barShape(model, index, size)
      bar.frame = bounds
      bar.fillColor = model.color(Int(model.bars[base + 4])).cgColor
      let category = Int(model.bars[base + 5])
      switch transition {
      case .none:
        bar.removeAnimation(forKey: "path")
        bar.path = target
      case .entry:
        grow(bar, from: barShape(model, index, size, collapsed: true), to: target,
             delay: Double(category) * step, now: now, duration: revealDuration * 0.7)
      case .change:
        if index < oldCount {
          morphPath(bar, to: target)
        } else {
          grow(bar, from: barShape(model, index, size, collapsed: true), to: target,
               delay: 0, now: now, duration: changeDuration)
        }
      }
    }
  }

  private func grow(_ bar: CAShapeLayer, from: CGPath, to: CGPath, delay: Double, now: CFTimeInterval, duration: Double) {
    bar.removeAnimation(forKey: "path")
    bar.path = to
    let animation = CASpringAnimation(keyPath: "path")
    animation.fromValue = from
    animation.toValue = to
    animation.damping = 22
    animation.stiffness = 240
    animation.mass = 1
    animation.duration = max(duration, animation.settlingDuration)
    animation.beginTime = now + delay
    animation.fillMode = .backwards
    bar.add(animation, forKey: "path")
  }

  // MARK: Ring

  private func clearRing() {
    for ring in ringLayers { ring.removeFromSuperlayer() }
    ringLayers.removeAll()
    ringTrack.path = nil
  }

  private var ringRadius: CGFloat {
    max(0, (min(bounds.width, bounds.height) - model.ringThickness) / 2 - 4)
  }

  private var ringCenter: CGPoint {
    // A half ring sits on the bottom edge so it fills a wide, short view.
    if model.ringSweep <= 0.5 {
      return CGPoint(x: bounds.midX, y: bounds.maxY - model.ringThickness / 2 - 4)
    }
    return CGPoint(x: bounds.midX, y: bounds.midY)
  }

  /// Segment ends pulled in so round caps and gaps do not overlap their neighbours.
  private func insetSegments(_ model: ChartModel) -> [(CGFloat, CGFloat)] {
    let circumference = 2 * .pi * ringRadius * CGFloat(min(max(model.ringSweep, 0.05), 1))
    let pairs = stride(from: 0, to: model.segments.count - 1, by: 2).map {
      (CGFloat(model.segments[$0]), CGFloat(model.segments[$0 + 1]))
    }
    let visible = pairs.filter { $0.1 > $0.0 }.count
    guard visible > 1, circumference > 0 else { return pairs }
    let inset = (model.ringGap / 2 + model.ringThickness / 2) / circumference
    return pairs.map { start, end in
      guard end > start else { return (start, start) }
      let middle = (start + end) / 2
      let a = min(start + inset, middle)
      let b = max(end - inset, middle)
      return (a, max(b, a + 0.0005))
    }
  }

  private func drawRing(_ size: CGSize, previous: ChartModel?, transition: Transition) {
    let path = ChartGeometry.ringPath(center: ringCenter, radius: ringRadius, sweep: model.ringSweep)
    ringTrack.path = path
    ringTrack.lineWidth = model.ringThickness
    ringTrack.strokeColor = trackColor.cgColor
    let targets = insetSegments(model)
    while ringLayers.count > targets.count { ringLayers.removeLast().removeFromSuperlayer() }
    while ringLayers.count < targets.count {
      let ring = CAShapeLayer()
      ring.fillColor = nil
      ring.lineCap = .round
      ring.strokeStart = 0
      ring.strokeEnd = 0
      plot.addSublayer(ring)
      ringLayers.append(ring)
    }
    for (index, ring) in ringLayers.enumerated() {
      ring.frame = bounds
      ring.path = path
      ring.lineWidth = model.ringThickness
      ring.strokeColor = model.color(index).cgColor
      let (start, end) = targets[index]
      switch transition {
      case .none:
        ring.removeAnimation(forKey: "strokeStart")
        ring.removeAnimation(forKey: "strokeEnd")
        ring.strokeStart = start
        ring.strokeEnd = end
      case .entry:
        sweep(ring, start: start, end: end, fromStart: 0, fromEnd: 0, duration: revealDuration)
      case .change:
        let shown = ring.presentation()
        sweep(ring, start: start, end: end,
              fromStart: shown?.strokeStart ?? ring.strokeStart,
              fromEnd: shown?.strokeEnd ?? ring.strokeEnd,
              duration: changeDuration)
      }
    }
  }

  private func sweep(_ ring: CAShapeLayer, start: CGFloat, end: CGFloat, fromStart: CGFloat, fromEnd: CGFloat, duration: Double) {
    ring.removeAnimation(forKey: "strokeStart")
    ring.removeAnimation(forKey: "strokeEnd")
    ring.strokeStart = start
    ring.strokeEnd = end
    for (key, from, to) in [("strokeStart", fromStart, start), ("strokeEnd", fromEnd, end)] {
      let animation = CABasicAnimation(keyPath: key)
      animation.fromValue = from
      animation.toValue = to
      animation.duration = duration
      animation.timingFunction = CAMediaTimingFunction(controlPoints: 0.65, 0, 0.35, 1)
      ring.add(animation, forKey: key)
    }
  }

  // MARK: Selection

  private func select(_ index: Int, animated: Bool, force: Bool = false) {
    let next = isSelectable(index) ? index : -1
    guard force || next != selected else { return }
    let changed = next != selected
    selected = next
    let animate = animated && !reducedMotion && changed
    switch model.mark {
    case "bar":
      for (bar, layer) in barLayers.enumerated() {
        let category = Int(model.bars[bar * 7 + 5])
        setOpacity(layer, next < 0 || category == next ? 1 : dimOpacity, animated: animate)
      }
    case "ring":
      for (segment, layer) in ringLayers.enumerated() {
        setOpacity(layer, next < 0 || segment == next ? 1 : dimOpacity, animated: animate)
        let width = model.ringThickness + (segment == next ? 6 : 0)
        if animate {
          let animation = CABasicAnimation(keyPath: "lineWidth")
          animation.fromValue = layer.presentation()?.lineWidth ?? layer.lineWidth
          animation.toValue = width
          animation.duration = 0.2
          animation.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0, 0, 1)
          layer.add(animation, forKey: "lineWidth")
        }
        layer.lineWidth = width
      }
    default:
      drawCrosshair(animated: animate)
    }
    updateAccessibility()
  }

  private func setOpacity(_ layer: CALayer, _ value: Float, animated: Bool, duration: CFTimeInterval = 0.15) {
    let from = layer.presentation()?.opacity ?? layer.opacity
    layer.opacity = value
    guard animated else { return }
    let animation = CABasicAnimation(keyPath: "opacity")
    animation.fromValue = from
    animation.toValue = value
    animation.duration = duration
    layer.add(animation, forKey: "opacity")
  }

  private var selectableCount: Int {
    switch model.mark {
    case "bar": return model.slots.count
    case "ring": return model.segments.count / 2
    default: return samplesMode ? samples.lastIndex + 1 : model.pointCount
    }
  }

  private func isSelectable(_ index: Int) -> Bool {
    if samplesMode { return !samples.isEmpty && index >= samples.firstIndex && index <= samples.lastIndex }
    return index >= 0 && index < selectableCount
  }

  /// Unit x of a point of a line, from geometry or samples.
  private func unitPointX(_ index: Int) -> Double? {
    if liveMode {
      guard isSelectable(index) else { return nil }
      return samples.liveUnitX(index: index, headX: headX)
    }
    if samplesMode {
      guard isSelectable(index) else { return nil }
      return samples.unitX(index, samples.view(pixels: Double(bounds.width * displayScale)))
    }
    guard index >= 0, index < model.pointX.count else { return nil }
    return model.pointX[index]
  }

  /// Unit y of a series at a point, NaN for a gap.
  private func unitPointY(_ series: Int, _ index: Int) -> Double {
    if samplesMode {
      let value = samples.value(series: series, index: index)
      guard value.isFinite else { return .nan }
      return ChartSamples.unitY(value, min: samples.shownMin, max: samples.shownMax)
    }
    return model.y(series: series, index: index)
  }

  private var lineSeriesCount: Int { samplesMode ? samples.config.seriesCount : model.seriesCount }

  private func drawCrosshair(animated: Bool) {
    let size = bounds.size
    defer { updatePlotMask() }
    guard selected >= 0, let unitX = unitPointX(selected) else {
      CATransaction.begin()
      CATransaction.setDisableActions(!animated)
      CATransaction.setAnimationDuration(0.15)
      crosshair.opacity = 0
      for dot in dots { dot.opacity = 0 }
      CATransaction.commit()
      return
    }
    let x = unitX * size.width
    while dots.count < lineSeriesCount {
      let dot = CAShapeLayer()
      dot.path = UIBezierPath(arcCenter: .zero, radius: 5, startAngle: 0, endAngle: 2 * .pi, clockwise: true).cgPath
      dot.lineWidth = 2.5
      dot.opacity = 0
      layer.addSublayer(dot)
      dots.append(dot)
    }
    CATransaction.begin()
    // A short glide between points the controller or VoiceOver picks; under a finger the
    // crosshair stays on the point, a glide would trail it.
    let glide = animated && crosshair.opacity > 0 && !touching
    CATransaction.setDisableActions(!glide)
    CATransaction.setAnimationDuration(0.12)
    CATransaction.setAnimationTimingFunction(CAMediaTimingFunction(controlPoints: 0.2, 0, 0, 1))
    let line = CGMutablePath()
    line.move(to: CGPoint(x: x, y: 0))
    line.addLine(to: CGPoint(x: x, y: size.height))
    crosshair.path = line
    crosshair.strokeColor = crosshairColor.cgColor
    crosshair.opacity = 1
    for (index, dot) in dots.enumerated() {
      let y = unitPointY(index, selected)
      guard index < lineSeriesCount, y.isFinite, !isHidden(index) else {
        dot.opacity = 0
        continue
      }
      dot.fillColor = model.color(index).cgColor
      dot.strokeColor = haloColor.cgColor
      // A soft glow of the series color around the ring.
      dot.shadowColor = model.color(index).cgColor
      dot.shadowOpacity = 0.45
      dot.shadowRadius = 6
      dot.shadowOffset = .zero
      dot.position = CGPoint(x: x, y: y * size.height)
      dot.opacity = 1
    }
    CATransaction.commit()
  }

  // MARK: Touch

  private func configureGestures() {
    let scrubs = interaction == "scrub" || interaction == "tap"
    pan.isEnabled = scrubs && model.mark != "ring"
    hold.isEnabled = scrubs && model.mark != "ring"
    tap.isEnabled = interaction == "tap"
  }

  override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    guard recognizer === pan else { return super.gestureRecognizerShouldBegin(recognizer) }
    // Only a sideways drag scrubs; a vertical one belongs to the scroll view.
    let velocity = pan.velocity(in: self)
    return model.vertical || model.mark != "bar" ? abs(velocity.x) > abs(velocity.y) : abs(velocity.y) > abs(velocity.x)
  }

  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool {
    (recognizer === pan && other === hold) || (recognizer === hold && other === pan)
  }

  /// An enclosing scroll view waits until a drag turns out not to be sideways.
  func gestureRecognizer(
    _ recognizer: UIGestureRecognizer,
    shouldBeRequiredToFailBy other: UIGestureRecognizer
  ) -> Bool {
    recognizer === pan && other is UIPanGestureRecognizer && other.view is UIScrollView
  }

  private func index(at point: CGPoint) -> Int {
    switch model.mark {
    case "bar":
      let along = model.vertical ? point.x / max(bounds.width, 1) : point.y / max(bounds.height, 1)
      return ChartGeometry.nearest(model.slots, Double(along))
    case "ring":
      let center = ringCenter
      let dx = point.x - center.x
      let dy = point.y - center.y
      let distance = hypot(dx, dy)
      guard abs(distance - ringRadius) <= model.ringThickness / 2 + 14 else { return -1 }
      let turn = min(max(model.ringSweep, 0.05), 1)
      let start = turn >= 1 ? -Double.pi / 2 : -Double.pi / 2 - Double.pi * turn
      var angle = atan2(Double(dy), Double(dx)) - start
      while angle < 0 { angle += 2 * .pi }
      let fraction = angle / (2 * .pi * turn)
      var index = 0
      while index * 2 + 1 < model.segments.count {
        if fraction >= model.segments[index * 2], fraction <= model.segments[index * 2 + 1] { return index }
        index += 1
      }
      return -1
    default:
      if samplesMode {
        let view = samples.view(pixels: Double(bounds.width * displayScale))
        return samples.nearest(view, unitX: Double(point.x / max(bounds.width, 1)))
      }
      return ChartGeometry.nearest(model.pointX, Double(point.x / max(bounds.width, 1)))
    }
  }

  /// The point's x in this view, where a tooltip anchors.
  private func anchor(of index: Int) -> CGFloat {
    switch model.mark {
    case "bar":
      guard index >= 0, index < model.slots.count else { return 0 }
      return model.vertical ? CGFloat(model.slots[index]) * bounds.width : bounds.midX
    case "ring":
      return bounds.midX
    default:
      guard let x = unitPointX(index) else { return 0 }
      return CGFloat(x) * bounds.width
    }
  }

  @objc private func handleTrack(_ recognizer: UIGestureRecognizer) {
    let point = recognizer.location(in: self)
    if liveMode {
      switch recognizer.state {
      case .began:
        guard tracker == nil else { return }
        tracker = recognizer
        touching = true
        trackLive(point, ended: false)
      case .changed:
        guard tracker === recognizer else { return }
        trackLive(point, ended: false)
      case .ended, .cancelled, .failed:
        guard tracker === recognizer else { return }
        tracker = nil
        touching = false
        trackLive(nil, ended: true)
      default:
        break
      }
      return
    }
    switch recognizer.state {
    case .began:
      // The pan and the long press can both recognize; the first one owns the scrub.
      guard tracker == nil else { return }
      tracker = recognizer
      touching = true
      haptics.prepare()
      move(to: index(at: point), phase: "begin")
    case .changed:
      guard tracker === recognizer else { return }
      move(to: index(at: point), phase: "move")
    case .ended, .cancelled, .failed:
      guard tracker === recognizer else { return }
      tracker = nil
      touching = false
      if interaction == "scrub" {
        select(-1, animated: true)
        emit(-1, 0, "end")
      } else {
        emit(selected, anchor(of: selected), "end")
      }
    default:
      break
    }
  }

  private func move(to index: Int, phase: String) {
    guard index >= 0, index != selected else { return }
    select(index, animated: true)
    // A tick per point helps on a dozen points; on thousands it would buzz.
    if phase == "begin" || selectableCount <= 200 {
      haptics.selectionChanged()
      haptics.prepare()
    }
    emit(index, anchor(of: index), phase)
  }

  /// Sends a selection to JavaScript. Scrub moves are coalesced to one per `selectInterval`; the
  /// latest always arrives, and every other phase goes at once after any pending move.
  private func emit(_ index: Int, _ x: CGFloat, _ phase: String) {
    if phase == "move", selectInterval > 0 {
      let now = CACurrentMediaTime()
      let wait = lastEmit + selectInterval - now
      if wait <= 0, !emitScheduled {
        lastEmit = now
        onSelect?(index, x, phase)
      } else {
        pendingEmit = (index, x, phase)
        if !emitScheduled {
          emitScheduled = true
          DispatchQueue.main.asyncAfter(deadline: .now() + max(wait, 0)) { [weak self] in self?.flushEmit() }
        }
      }
      return
    }
    if phase == "end" || phase == "tap" {
      pendingEmit = nil
    } else {
      flushEmit()
    }
    lastEmit = CACurrentMediaTime()
    onSelect?(index, x, phase)
  }

  private func flushEmit() {
    emitScheduled = false
    guard let (index, x, phase) = pendingEmit else { return }
    pendingEmit = nil
    lastEmit = CACurrentMediaTime()
    onSelect?(index, x, phase)
  }

  /// The scrub path of a finger at `x`, for the benchmarks: `begin`, `move` or `end`.
  func benchmarkTrack(_ x: CGFloat, phase: String) {
    let point = CGPoint(x: x, y: bounds.midY)
    if liveMode {
      touching = phase != "end"
      trackLive(point, ended: phase == "end")
      return
    }
    switch phase {
    case "begin":
      touching = true
      move(to: index(at: point), phase: "begin")
    case "end":
      touching = false
      if interaction == "scrub" {
        select(-1, animated: true)
        emit(-1, 0, "end")
      }
    default:
      move(to: index(at: point), phase: "move")
    }
  }

  @objc private func handleTap(_ recognizer: UITapGestureRecognizer) {
    let hit = index(at: recognizer.location(in: self))
    let next = hit == selected ? -1 : hit
    guard next != selected else { return }
    select(next, animated: true)
    haptics.selectionChanged()
    onSelect?(next, anchor(of: next), "tap")
  }

  // MARK: Accessibility

  private func updateAccessibility() {
    accessibilityLabel = spokenLabel
    let count = samplesMode ? pointLabels.count : selectableCount
    // A large chart reads the range a sample falls in, one label per range.
    let label = samplesMode && selected >= 0 ? samples.bin(of: selected) : selected
    if label >= 0, label < pointLabels.count {
      accessibilityValue = pointLabels[label]
    } else {
      accessibilityValue = summary
    }
    accessibilityTraits = count > 0 && !pointLabels.isEmpty ? [.adjustable] : [.image]
  }

  override func accessibilityIncrement() {
    stepAccessibility(1)
  }

  override func accessibilityDecrement() {
    stepAccessibility(-1)
  }

  private func stepAccessibility(_ delta: Int) {
    if samplesMode {
      let peaks = samples.bins().peaks
      guard !peaks.isEmpty else { return }
      let current = selected >= 0 ? samples.bin(of: selected) : -1
      let bin = current < 0 ? (delta > 0 ? 0 : peaks.count - 1) : min(peaks.count - 1, max(0, current + delta))
      guard bin != current || selected < 0 else { return }
      let next = peaks[bin]
      select(next, animated: true)
      emit(next, anchor(of: next), "accessibility")
      return
    }
    let count = selectableCount
    guard count > 0 else { return }
    let next = selected < 0 ? (delta > 0 ? 0 : count - 1) : min(count - 1, max(0, selected + delta))
    guard next != selected else { return }
    select(next, animated: true)
    onSelect?(next, anchor(of: next), "accessibility")
  }

  /// The Audio Graph of a large chart: the mean of each spoken range, not every sample.
  private func sampleDescriptor() -> AXChartDescriptor? {
    let means = samples.bins().means
    guard !means.isEmpty else { return nil }
    let names = (0..<means.count).map { $0 < pointLabels.count ? pointLabels[$0] : String($0 + 1) }
    let xAxis = AXCategoricalDataAxisDescriptor(title: "", categoryOrder: names)
    let low = samples.targetMin
    let high = samples.targetMax > low ? samples.targetMax : low + 1
    let yAxis = AXNumericDataAxisDescriptor(title: spokenLabel, range: low...high, gridlinePositions: []) { value in
      String(format: "%g", value)
    }
    let points = means.enumerated().compactMap { index, mean -> AXDataPoint? in
      mean.isFinite ? AXDataPoint(x: names[index], y: mean, additionalValues: [], label: names[index]) : nil
    }
    let name = seriesNames.first ?? spokenLabel
    let series = AXDataSeriesDescriptor(name: name, isContinuous: true, dataPoints: points)
    return AXChartDescriptor(title: spokenLabel, summary: summary.isEmpty ? nil : summary, xAxis: xAxis, yAxis: yAxis, additionalAxes: [], series: [series])
  }

  /// Audio Graphs: VoiceOver can play the series as tones and read its statistics.
  var accessibilityChartDescriptor: AXChartDescriptor? {
    get { chartDescriptor() }
    set {}
  }

  private func chartDescriptor() -> AXChartDescriptor? {
    if samplesMode { return sampleDescriptor() }
    let count = model.mark == "ring" ? model.segments.count / 2 : (model.mark == "bar" ? model.slots.count : model.pointCount)
    guard count > 0 else { return nil }
    let names = categoryLabels
    let xAxis = AXCategoricalDataAxisDescriptor(
      title: "",
      categoryOrder: (0..<count).map { $0 < names.count ? names[$0] : String($0 + 1) }
    )
    let low = valueMin.isFinite ? valueMin : 0
    let high = valueMax.isFinite && valueMax > low ? valueMax : low + 1
    let yAxis = AXNumericDataAxisDescriptor(
      title: spokenLabel,
      range: low...high,
      gridlinePositions: [],
      valueDescriptionProvider: { [weak self] value in
        guard let self else { return String(value) }
        // The app's own text for the nearest point, so units and locale match the screen.
        let index = self.values.firstIndex { abs($0 - value) < 1e-9 }
        if let index, index % count < self.pointLabels.count { return self.pointLabels[index % count] }
        return String(format: "%g", value)
      }
    )
    let seriesTotal = max(1, values.count / count)
    let series = (0..<seriesTotal).map { seriesIndex -> AXDataSeriesDescriptor in
      let points = (0..<count).compactMap { index -> AXDataPoint? in
        let at = seriesIndex * count + index
        guard at < values.count, values[at].isFinite else { return nil }
        let category = index < names.count ? names[index] : String(index + 1)
        return AXDataPoint(x: category, y: values[at], additionalValues: [], label: index < pointLabels.count ? pointLabels[index] : nil)
      }
      let name = seriesIndex < seriesNames.count ? seriesNames[seriesIndex] : spokenLabel
      return AXDataSeriesDescriptor(name: name, isContinuous: model.mark == "line", dataPoints: points)
    }
    return AXChartDescriptor(title: spokenLabel, summary: summary.isEmpty ? nil : summary, xAxis: xAxis, yAxis: yAxis, additionalAxes: [], series: series)
  }
}

/// Breaks the retain cycle between a display link and its view.
private final class ClockTarget: NSObject {
  weak var canvas: ChartCanvasView?

  init(_ canvas: ChartCanvasView) {
    self.canvas = canvas
  }

  @objc func tick(_ link: CADisplayLink) {
    guard let canvas else {
      link.invalidate()
      return
    }
    canvas.tickClock(link)
  }
}
