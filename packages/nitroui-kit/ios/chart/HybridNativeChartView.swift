internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// The chart host. Props arrive one by one; `afterUpdate` hands the canvas a new model only when
/// `revision` moved, so a selection or color change never restarts an animation.
final class HybridNativeChartView: HybridNativeChartViewSpec {
  typealias AllowedChildrenType = Never

  let view = ChartCanvasView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var mark = "line"
  var revision: Double = -1
  private var appliedRevision: Double = -1

  var paths: [Double] = []
  var pathOffsets: [Double] = []
  var areaFill: Double = 0
  var areaOpacity: Double = 0.24
  var baseline: Double = 1
  var strokeWidth: Double = 2
  var seriesDashes: [Double] = []
  var pointX: [Double] = []
  var pointY: [Double] = []
  var markers: [Double] = []
  var endDot = false
  var pulse = false
  var shift: Double = 0
  var shiftDuration: Double = 0

  var source = "geometry"
  var seriesCount: Double = 1
  var capacity: Double = 0
  var curve = "monotone"
  var reduction = "auto"
  var visibleSamples: Double = 0
  var domainMin: Double = .nan
  var domainMax: Double = .nan
  var gridTicks: Double = 0
  var sampleInterval: Double = 0
  var accessibilityBins: Double = 0
  var selectInterval: Double = 0
  var onDomain: (any Callback<(Double, Double), Void>)? {
    didSet {
      guard let callback = onDomain else {
        view.samples.onDomain = nil
        return
      }
      // Domain changes happen inside `appendSamples`; tell JavaScript after that call returns.
      view.samples.onDomain = { min, max in
        DispatchQueue.main.async {
          do {
            try callback.callSync((min, max))
          } catch {
            UIErrorHandler.report(error)
          }
        }
      }
    }
  }

  var liveWindow: Double = 0
  var liveSmoothing: Double = 0.08
  var livePaused = false
  var liveExaggerate = false
  var liveMomentum = "off"
  var momentumArrows = false
  var momentumColor: [String] = []
  var positiveColor: Double?
  var negativeColor: Double?
  var badge = "none"
  var badgeText = ""
  var badgeColor: Double?
  var badgeTail = true
  var valueGuide = false
  var referenceValue: Double = .nan
  var referenceLabel = ""
  var placeholder = "none"
  var emptyText = ""
  var textColor: Double?
  /// Set straight from JavaScript while a finger scrubs, without a render.
  var scrubLabel = "" {
    didSet { if scrubLabel != oldValue { view.setScrubLabel(scrubLabel) } }
  }
  var onScrub: (any Callback<(Double, Double, String), Void>)? {
    didSet {
      guard let callback = onScrub else {
        view.onScrub = nil
        return
      }
      view.onScrub = { time, value, phase in
        do {
          try callback.callSync((time, value, phase))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }

  var seriesHidden: [Double] = []
  var scrubFade: Double = 1
  var edgeFade: Double = 0
  var barCorner = "round"
  var gridDash: Double = 0

  var samplesHandle: Double = 0

  func samplesChanged(series: Double, appended: Double) throws {
    applySamplesConfig()
    view.samplesChanged(series: Int(series), appended: Int(appended))
  }

  func sampleSummary(series: Double, bins: Double) throws -> [Double] {
    view.samples.summary(series: Int(series), count: min(max(Int(bins), 0), 256))
  }

  func sampleAt(series: Double, index: Double) throws -> Double {
    view.samples.value(series: Int(series), index: Int(index))
  }

  private func applySamplesConfig() {
    var config = SamplesConfig()
    config.seriesCount = max(Int(seriesCount), 1)
    config.capacity = max(Int(capacity), 0)
    config.curve = curve
    config.reduction = reduction
    config.visibleSamples = max(Int(visibleSamples), 0)
    config.domainMin = domainMin.isFinite ? domainMin : nil
    config.domainMax = domainMax.isFinite ? domainMax : nil
    config.gridTicks = gridTicks
    config.sampleInterval = max(sampleInterval, 0)
    config.accessibilityBins = max(Int(accessibilityBins), 0)
    view.configureSamples(config, handle: samplesHandle)
  }

  private func applyLive() {
    var settings = LiveSettings()
    settings.window = liveWindow > 0 && liveWindow.isFinite ? liveWindow : 30
    settings.smoothing = liveSmoothing.isFinite ? min(max(liveSmoothing, 0), 1) : 0.08
    settings.exaggerate = liveExaggerate
    settings.paused = livePaused
    settings.momentum = liveMomentum
    settings.pulse = pulse && endDot
    for (index, hidden) in seriesHidden.prefix(8).enumerated() where hidden == 1 {
      settings.hiddenSeries |= 1 << index
    }
    settings.loading = placeholder == "loading"
    var style = LiveStyle()
    style.dot = endDot
    style.pulse = pulse
    style.arrows = momentumArrows && liveMomentum != "off"
    style.tintBadge = momentumColor.contains("badge") && liveMomentum != "off"
    style.tintLine = momentumColor.contains("line") && liveMomentum != "off"
    style.badge = badge
    style.badgeTail = badgeTail
    style.badgeText = badgeText
    style.valueGuide = valueGuide
    style.referenceValue = referenceValue
    style.referenceLabel = referenceLabel
    style.referenceColor = color(referenceColor, .secondaryLabel)
    style.placeholder = placeholder
    style.emptyText = emptyText
    style.badgeColor = badgeColor.map { UIColor(rgba: UInt32($0)) }
    style.positiveColor = color(positiveColor, .systemGreen)
    style.negativeColor = color(negativeColor, .systemRed)
    style.textColor = color(textColor, .secondaryLabel)
    view.configureLive(settings, style: style)
  }

  var bars: [Double] = []
  var orientation = "vertical"
  var barRadius: Double = 6
  var slots: [Double] = []

  var segments: [Double] = []
  var ringThickness: Double = 14
  var ringGap: Double = 3
  var ringSweep: Double = 1

  var gridY: [Double] = []
  var gridX: [Double] = []
  var references: [Double] = []
  var bands: [Double] = []

  var seriesColors: [Double] = []
  var trackColor: Double?
  var gridColor: Double?
  var referenceColor: Double?
  var bandColor: Double?
  var crosshairColor: Double?
  var haloColor: Double?

  var selectedIndex: Double = -1
  /// Moves after each selection a person made here; the update re-applies `selectedIndex`.
  var selectionRevision: Double = 0
  var interaction = "none"
  var dimOpacity: Double = 0.35
  var onSelect: (any Callback<(Double, Double, String), Void>)? {
    didSet {
      guard let callback = onSelect else {
        view.onSelect = nil
        return
      }
      view.onSelect = { index, x, phase in
        do {
          try callback.callSync((Double(index), Double(x), phase))
        } catch {
          UIErrorHandler.report(error)
        }
      }
    }
  }

  var animateEntry = true
  var revealDuration: Double = 0.9
  var changeDuration: Double = 0.45
  var stagger: Double = 0.04
  var reducedMotion = false

  var label = ""
  var summary = ""
  var pointLabels: [String] = []
  var seriesNames: [String] = []
  var categoryLabels: [String] = []
  var values: [Double] = []
  var valueMin: Double = 0
  var valueMax: Double = 1

  override init() throws {
    try super.init()
    let pointer = Unmanaged.passUnretained(view).toOpaque()
    // The chart fills the size its layout gives it; it has no intrinsic size.
    NLSetMeasureCallback(layoutNode.ref, pointer) { _, width, widthMode, height, heightMode in
      func axis(_ limit: Float, _ mode: NLConstraintMode) -> Float {
        if mode == NLMeasureUndefined || !limit.isFinite { return 0 }
        return limit
      }
      return NLSize(width: axis(width, widthMode), height: axis(height, heightMode))
    }
  }

  func setFrame(frame: Frame) throws {
    view.bounds.size = CGSize(width: frame.width, height: frame.height)
    view.center = CGPoint(x: frame.x + frame.width / 2, y: frame.y + frame.height / 2)
    view.setNeedsLayout()
  }

  private func color(_ value: Double?, _ fallback: UIColor) -> UIColor {
    value.map { UIColor(rgba: UInt32($0)) } ?? fallback
  }

  func afterUpdate() {
    view.reducedMotion = reducedMotion
    view.animateEntry = animateEntry
    view.revealDuration = max(revealDuration, 0)
    view.changeDuration = max(changeDuration, 0)
    view.stagger = max(stagger, 0)
    view.trackColor = color(trackColor, .secondarySystemFill)
    view.gridColor = color(gridColor, .separator)
    view.referenceColor = color(referenceColor, .secondaryLabel)
    view.bandColor = color(bandColor, .secondarySystemFill)
    view.crosshairColor = color(crosshairColor, .secondaryLabel)
    view.haloColor = color(haloColor, .systemBackground)
    view.dimOpacity = Float(dimOpacity)
    view.spokenLabel = label
    view.summary = summary
    view.pointLabels = pointLabels
    view.seriesNames = seriesNames
    view.categoryLabels = categoryLabels
    view.values = values
    view.valueMin = valueMin
    view.valueMax = valueMax
    view.interaction = interaction
    view.source = source
    view.selectInterval = max(selectInterval, 0)
    view.scrubFade = Float(min(max(scrubFade, 0), 1))
    view.edgeFade = CGFloat(max(edgeFade, 0))
    view.gridDash = CGFloat(max(gridDash, 0))
    view.setSeriesHidden(seriesHidden.map { $0 == 1 })
    if source == "samples" {
      applySamplesConfig()
      applyLive()
    } else {
      view.samples.configure(SamplesConfig(), handle: 0)
    }

    if revision != appliedRevision {
      appliedRevision = revision
      var model = ChartModel()
      model.mark = mark
      model.paths = paths
      model.pathOffsets = pathOffsets
      model.areaFill = Int(areaFill)
      model.areaOpacity = areaOpacity
      model.baseline = baseline
      model.strokeWidth = CGFloat(strokeWidth)
      model.seriesDashes = seriesDashes
      model.pointX = pointX
      model.pointY = pointY
      model.markers = markers
      model.endDot = endDot
      model.pulse = pulse
      model.shift = shift
      model.shiftDuration = shiftDuration
      model.bars = bars
      model.vertical = orientation != "horizontal"
      model.squircle = barCorner == "squircle"
      model.barRadius = CGFloat(barRadius)
      model.slots = slots
      model.segments = segments
      model.ringThickness = CGFloat(ringThickness)
      model.ringGap = CGFloat(ringGap)
      model.ringSweep = ringSweep
      model.gridY = gridY
      model.gridX = gridX
      model.references = references
      model.bands = bands
      model.seriesColors = seriesColors.map { UIColor(rgba: UInt32($0)) }
      view.apply(model)
    }
    view.applySelection(Int(selectedIndex))
  }
}
