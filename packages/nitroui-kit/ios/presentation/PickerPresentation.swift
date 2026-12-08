internal import UIKit

final class PickerPresentation: CancellablePresentation {
  private let heading = UILabel()
  let done = UIButton(configuration: .filled())
  let cancel = UIButton(configuration: .plain())
  private let content: UIView
  private let titleText: String
  private let doneLabel: String
  private let cancelLabel: String
  private let onDone: () -> Void

  init(content: UIView, title: String, doneLabel: String, cancelLabel: String, onDone: @escaping () -> Void, onCancel: @escaping () -> Void) {
    self.content = content
    titleText = title
    self.doneLabel = doneLabel
    self.cancelLabel = cancelLabel
    self.onDone = onDone
    super.init(nibName: nil, bundle: nil)
    self.onCancel = onCancel
    modalPresentationStyle = .overFullScreen
  }

  required init?(coder: NSCoder) { nil }

  override func loadView() {
    view = backdrop
    view.backgroundColor = UIColor.black.withAlphaComponent(0.42)
    view.accessibilityViewIsModal = true

    heading.text = titleText
    heading.font = .preferredFont(forTextStyle: .headline)
    heading.adjustsFontForContentSizeCategory = true
    heading.numberOfLines = 0
    heading.accessibilityTraits.insert(.header)
    done.setTitle(doneLabel, for: .normal)
    cancel.setTitle(cancelLabel, for: .normal)
    done.addAction(UIAction { [weak self] _ in self?.onDone() }, for: .touchUpInside)
    cancel.addAction(UIAction { [weak self] _ in self?.onCancel?() }, for: .touchUpInside)

    let buttons = UIStackView(arrangedSubviews: [cancel, done])
    buttons.distribution = .fillEqually
    buttons.spacing = 12
    buttons.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    let stack = UIStackView(arrangedSubviews: [heading, content, buttons])
    stack.axis = .vertical
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    stack.backgroundColor = .secondarySystemGroupedBackground
    stack.layer.cornerRadius = 24
    stack.isLayoutMarginsRelativeArrangement = true
    stack.layoutMargins = UIEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
    view.addSubview(stack)

    let safeArea = view.safeAreaLayoutGuide
    let preferredWidth = stack.widthAnchor.constraint(equalToConstant: 360)
    preferredWidth.priority = .defaultHigh
    NSLayoutConstraint.activate([
      preferredWidth,
      stack.widthAnchor.constraint(lessThanOrEqualTo: safeArea.widthAnchor, constant: -32),
      stack.centerXAnchor.constraint(equalTo: safeArea.centerXAnchor),
      stack.centerYAnchor.constraint(equalTo: safeArea.centerYAnchor),
      stack.topAnchor.constraint(greaterThanOrEqualTo: safeArea.topAnchor)
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    UIAccessibility.post(notification: .screenChanged, argument: heading)
  }

}
