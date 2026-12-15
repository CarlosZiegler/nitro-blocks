internal import ImageIO
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

private final class ActivityLogo: UIImageView {
  nonisolated(unsafe) private static let cache: NSCache<NSURL, UIImage> = {
    let cache = NSCache<NSURL, UIImage>()
    cache.totalCostLimit = 4 * 1024 * 1024
    return cache
  }()
  private var task: URLSessionDataTask?
  private var request: URL?
  private var revision = 0
  override init(frame: CGRect) {
    super.init(frame: frame)
    contentMode = .scaleAspectFit
    clipsToBounds = true
  }

  required init?(coder: NSCoder) { nil }
  deinit { task?.cancel() }

  func load(_ value: String) {
    let url = URL(string: value).flatMap { $0.scheme == "https" ? $0 : nil }
    if url == request && (image != nil || task != nil) { return }
    reset()
    guard let url else { return }
    request = url
    if let cached = Self.cache.object(forKey: url as NSURL) { image = cached; return }
    let activeRevision = revision
    task = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
      let decoded = data.flatMap(Self.decode)
      if let decoded, let pixels = decoded.cgImage {
        Self.cache.setObject(decoded, forKey: url as NSURL, cost: pixels.bytesPerRow * pixels.height)
      }
      DispatchQueue.main.async { [weak self] in
        guard let self, self.revision == activeRevision else { return }
        self.image = decoded
        self.task = nil
      }
    }
    task?.resume()
  }

  nonisolated private static func decode(_ data: Data) -> UIImage? {
    guard data.count <= 256 * 1024,
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          let pixels = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 160,
          ] as CFDictionary) else { return nil }
    return UIImage(cgImage: pixels)
  }

  func reset() {
    revision += 1
    task?.cancel()
    task = nil
    request = nil
    image = nil
  }
}

private final class ActivityCell: UITableViewCell {
  private let logo = ActivityLogo(frame: .zero)
  private let mark = UILabel()
  private let badge = UIView()
  private let title = UILabel()
  private let status = UILabel()
  private let mainAmount = UILabel()
  private let secondAmount = UILabel()

  override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
    super.init(style: style, reuseIdentifier: reuseIdentifier)
    isAccessibilityElement = true
    selectedBackgroundView = UIView()
    let emblem = UIView()
    emblem.addSubview(mark)
    emblem.addSubview(logo)
    emblem.addSubview(badge)
    mark.textAlignment = .center
    mark.font = .preferredFont(forTextStyle: .headline)
    mark.adjustsFontForContentSizeCategory = true
    mark.adjustsFontSizeToFitWidth = true
    mark.layer.cornerRadius = 13
    mark.clipsToBounds = true
    logo.layer.cornerRadius = 13
    badge.layer.cornerRadius = 5
    title.font = .preferredFont(forTextStyle: .headline)
    status.font = .preferredFont(forTextStyle: .caption1)
    title.numberOfLines = 0
    status.numberOfLines = 0
    mainAmount.numberOfLines = 1
    secondAmount.numberOfLines = 1
    for label in [title, status, mainAmount, secondAmount] {
      label.adjustsFontForContentSizeCategory = true
    }
    let amountPriority = UILayoutPriority(rawValue: UILayoutPriority.defaultHigh.rawValue + 1)
    for label in [mainAmount, secondAmount] {
      label.adjustsFontSizeToFitWidth = true
      label.minimumScaleFactor = 0.65
      label.textAlignment = .natural
      label.setContentCompressionResistancePriority(amountPriority, for: .horizontal)
    }
    let info = UIStackView(arrangedSubviews: [title, status])
    let amounts = UIStackView(arrangedSubviews: [mainAmount, secondAmount])
    info.axis = .vertical
    amounts.axis = .vertical
    amounts.alignment = .trailing
    let stack = UIStackView(arrangedSubviews: [emblem, info, amounts])
    stack.spacing = 12
    stack.alignment = .center
    contentView.addSubview(stack)

    for view in [stack, emblem, mark, logo, badge] { view.translatesAutoresizingMaskIntoConstraints = false }
    let margin = contentView.layoutMarginsGuide
    NSLayoutConstraint.activate([
      stack.leadingAnchor.constraint(equalTo: margin.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: margin.trailingAnchor),
      stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 10),
      stack.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -10),
      emblem.widthAnchor.constraint(equalToConstant: 40), emblem.heightAnchor.constraint(equalToConstant: 40),
      mark.leadingAnchor.constraint(equalTo: emblem.leadingAnchor), mark.trailingAnchor.constraint(equalTo: emblem.trailingAnchor),
      mark.topAnchor.constraint(equalTo: emblem.topAnchor), mark.bottomAnchor.constraint(equalTo: emblem.bottomAnchor),
      logo.leadingAnchor.constraint(equalTo: emblem.leadingAnchor), logo.trailingAnchor.constraint(equalTo: emblem.trailingAnchor),
      logo.topAnchor.constraint(equalTo: emblem.topAnchor), logo.bottomAnchor.constraint(equalTo: emblem.bottomAnchor),
      badge.widthAnchor.constraint(equalToConstant: 10), badge.heightAnchor.constraint(equalToConstant: 10),
      badge.trailingAnchor.constraint(equalTo: emblem.trailingAnchor), badge.bottomAnchor.constraint(equalTo: emblem.bottomAnchor),
      amounts.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor, multiplier: 0.55),
    ])
  }

  required init?(coder: NSCoder) { nil }

  override func prepareForReuse() {
    super.prepareForReuse()
    logo.reset()
  }

  func bind(_ item: ActivityRecord, theme: ActivityAppearance, selectable: Bool) {
    let foreground = UIColor(rgba: UInt32(theme.foreground))
    let muted = UIColor(rgba: UInt32(theme.muted))
    let surface = UIColor(rgba: UInt32(theme.surface))
    let success = UIColor(rgba: UInt32(theme.success))
    let background = UIColor(rgba: UInt32(theme.background))
    backgroundColor = background
    selectedBackgroundView?.backgroundColor = foreground.withAlphaComponent(theme.highlightOpacity)
    title.text = item.title
    title.textColor = foreground
    mark.text = item.logo ?? item.title.trimmingCharacters(in: .whitespacesAndNewlines).first.map(String.init)
    mark.textColor = foreground
    mark.backgroundColor = surface
    logo.load(item.logoUrl)
    badge.isHidden = item.status.isEmpty
    badge.layer.borderWidth = 1
    badge.layer.borderColor = background.cgColor
    badge.backgroundColor = switch item.status {
    case "pending": UIColor(rgba: UInt32(theme.warning))
    case "failed": UIColor(rgba: UInt32(theme.danger))
    case "completed": success
    default: muted
    }
    status.text = item.subtitle
    status.textColor = muted
    status.isHidden = item.subtitle.isEmpty
    let accent = item.cancelled ? muted : item.positive ? success : foreground
    let mainFont = UIFont.monospacedDigitSystemFont(ofSize: UIFont.preferredFont(forTextStyle: .callout).pointSize, weight: .semibold)
    let secondFont = UIFont.monospacedDigitSystemFont(ofSize: UIFont.preferredFont(forTextStyle: .caption1).pointSize, weight: .regular)
    mainAmount.attributedText = amount(item.amount, font: mainFont, color: accent, strike: item.cancelled)
    secondAmount.attributedText = amount(item.secondaryAmount, font: secondFont, color: muted, strike: item.cancelled)
    secondAmount.isHidden = item.secondaryAmount.isEmpty
    accessibilityLabel = [item.title, item.subtitle, item.amount, item.secondaryAmount].filter { !$0.isEmpty }.joined(separator: ", ")
    setSelectable(selectable)
  }

  func setSelectable(_ selectable: Bool) {
    accessibilityTraits = selectable ? .button : .staticText
    selectionStyle = selectable ? .default : .none
  }

  private func amount(_ value: String, font: UIFont, color: UIColor, strike: Bool) -> NSAttributedString {
    NSAttributedString(string: value, attributes: [
      .font: font, .foregroundColor: color, .strikethroughStyle: strike ? NSUnderlineStyle.single.rawValue : 0,
    ])
  }
}

private final class ActivityTableController: NSObject, UITableViewDelegate {
  let view = UITableView(frame: .zero, style: .plain)
  private lazy var dataSource = UITableViewDiffableDataSource<String, String>(tableView: view) {
    [weak self] table, path, id in
    guard let cell = table.dequeueReusableCell(withIdentifier: "activity", for: path) as? ActivityCell
    else { return UITableViewCell() }
    self?.bind(cell, id: id)
    return cell
  }
  private var sections: [ActivitySectionOrder] = []
  private var rows: [String: ActivityRecord] = [:]
  private var positions: [String: IndexPath] = [:]
  private var reportedTail: Tail?
  private var checkingEnd = false
  private struct Tail: Equatable {
    let lastID: String
    let count: Int
  }

  var appearance: ActivityAppearance? {
    didSet {
      guard appearance != oldValue else { return }
      view.accessibilityLabel = appearance?.label
      if let appearance {
        view.backgroundColor = UIColor(rgba: UInt32(appearance.background))
        view.separatorColor = UIColor(rgba: UInt32(appearance.separator))
      }
      refreshVisibleContent()
    }
  }
  var select: ((String) -> Void)?
  var endReached: (() -> Void)? { didSet { checkEnd() } }
  var selectable = false {
    didSet {
      guard selectable != oldValue else { return }
      view.allowsSelection = selectable
      for cell in view.visibleCells { (cell as? ActivityCell)?.setSelectable(selectable) }
    }
  }

  override init() {
    super.init()
    view.register(ActivityCell.self, forCellReuseIdentifier: "activity")
    view.register(UITableViewHeaderFooterView.self, forHeaderFooterViewReuseIdentifier: "date")
    view.sectionHeaderTopPadding = 0
    view.rowHeight = UITableView.automaticDimension
    view.estimatedRowHeight = 64
    view.sectionHeaderHeight = UITableView.automaticDimension
    view.estimatedSectionHeaderHeight = 34
    view.contentInsetAdjustmentBehavior = .never
    view.allowsSelection = false
    view.dataSource = dataSource
    view.delegate = self
  }

  func updateData(order: [ActivitySectionOrder]?, changes: [ActivityRecord], removals: [String]) {
    let previous = dataSource.snapshot()
    for id in removals { rows.removeValue(forKey: id) }
    for row in changes { rows[row.id] = row }
    var next = previous
    if let order {
      sections = order
      positions.removeAll(keepingCapacity: true)
      next = NSDiffableDataSourceSnapshot<String, String>()
      next.appendSections(order.map(\.id))
      for (sectionIndex, section) in order.enumerated() {
        next.appendItems(section.rowIds, toSection: section.id)
        for (rowIndex, id) in section.rowIds.enumerated() {
          positions[id] = IndexPath(row: rowIndex, section: sectionIndex)
        }
      }
    }
    let existing = Set(previous.itemIdentifiers)
    next.reconfigureItems(changes.map(\.id).filter { existing.contains($0) && positions[$0] != nil })
    dataSource.apply(next, animatingDifferences: false)
    if order != nil { refreshHeaders() }
    checkEnd()
  }

  func scrollTo(id: String, animated: Bool) -> Bool {
    guard let index = positions[id] else { return false }
    view.scrollToRow(at: index, at: .top, animated: animated)
    return true
  }

  private func bind(_ cell: ActivityCell, id: String) {
    guard let row = rows[id], let appearance else { return }
    cell.bind(row, theme: appearance, selectable: selectable)
  }

  private func refreshVisibleContent() {
    for case let cell as ActivityCell in view.visibleCells {
      if let path = view.indexPath(for: cell), let id = dataSource.itemIdentifier(for: path) {
        bind(cell, id: id)
      }
    }
    refreshHeaders()
  }

  private func refreshHeaders() {
    let visibleSections = Set((view.indexPathsForVisibleRows ?? []).map(\.section))
    for section in visibleSections {
      if let header = view.headerView(forSection: section) { bindHeader(header, section: section) }
    }
  }

  private func bindHeader(_ header: UITableViewHeaderFooterView, section: Int) {
    guard let appearance, sections.indices.contains(section) else { return }
    var content = UIListContentConfiguration.plainHeader()
    content.text = sections[section].label
    content.textProperties.font = .preferredFont(forTextStyle: .footnote)
    content.textProperties.color = UIColor(rgba: UInt32(appearance.muted))
    header.contentConfiguration = content
    var background = UIBackgroundConfiguration.clear()
    background.backgroundColor = UIColor(rgba: UInt32(appearance.background))
    header.backgroundConfiguration = background
    header.isAccessibilityElement = true
    header.accessibilityLabel = sections[section].label
    header.accessibilityTraits = .header
  }

  func tableView(_ tableView: UITableView, viewForHeaderInSection section: Int) -> UIView? {
    guard let header = tableView.dequeueReusableHeaderFooterView(withIdentifier: "date") else { return nil }
    bindHeader(header, section: section)
    return header
  }

  func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
    tableView.deselectRow(at: indexPath, animated: false)
    if let id = dataSource.itemIdentifier(for: indexPath) { select?(id) }
  }

  func tableView(_ tableView: UITableView, willDisplay cell: UITableViewCell, forRowAt indexPath: IndexPath) {
    checkEnd()
  }

  func scrollViewDidScroll(_ scrollView: UIScrollView) { checkEnd() }

  private func checkEnd() {
    guard endReached != nil, !checkingEnd else { return }
    checkingEnd = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.checkingEnd = false
      guard self.view.window != nil, let endReached = self.endReached,
            let section = self.sections.last, let id = section.rowIds.last,
            let visible = self.view.indexPathsForVisibleRows?.max(),
            visible.section == self.sections.count - 1,
            visible.row >= section.rowIds.count - 3 else { return }
      let tail = Tail(lastID: id, count: self.rows.count)
      guard self.reportedTail != tail else { return }
      self.reportedTail = tail
      endReached()
    }
  }
}

final class HybridNativeActivityList: HybridNativeActivityListSpec {
  typealias AllowedChildrenType = Never
  private let controller = ActivityTableController()
  var view: UIView { controller.view }
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  var appearance: ActivityAppearance? { didSet { controller.appearance = appearance } }
  var onSelect: (any Callback<String, Void>)? {
    didSet { controller.selectable = onSelect != nil }
  }
  var onEndReached: (any Callback<(), Void>)? {
    didSet {
      controller.endReached = onEndReached == nil ? nil : { [weak self] in
        do { try self?.onEndReached?.callSync() }
        catch { UIErrorHandler.report(error) }
      }
    }
  }

  override init() throws {
    try super.init()
    controller.select = { [weak self] id in
      do { try self?.onSelect?.callSync(id) }
      catch { UIErrorHandler.report(error) }
    }
  }

  func updateData(order: [ActivitySectionOrder]?, changes: [ActivityRecord], removals: [String]) {
    controller.updateData(order: order, changes: changes, removals: removals)
  }

  func scrollTo(id: String, animated: Bool) -> Bool {
    controller.scrollTo(id: id, animated: animated)
  }
}
