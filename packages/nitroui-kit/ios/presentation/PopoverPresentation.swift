internal import UIKit

final class PopoverPresentation: CancellablePresentation {
  private let content: UIView

  init(content: UIView) {
    self.content = content
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .popover
    preferredContentSize = content.bounds.size
  }

  required init?(coder: NSCoder) { nil }

  override func loadView() {
    view = backdrop
    view.accessibilityViewIsModal = true
    view.addSubview(content)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    content.frame = view.bounds
  }
}
