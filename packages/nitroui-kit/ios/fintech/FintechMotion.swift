internal import UIKit

func fintechShake(_ view: UIView, duration: Double) {
  guard duration > 0 else { return }
  let shake = CAKeyframeAnimation(keyPath: "transform.translation.x")
  shake.values = [0, -6, 5, -3, 2, 0]
  shake.duration = duration
  shake.timingFunction = CAMediaTimingFunction(name: .easeOut)
  view.layer.add(shake, forKey: "fintechShake")
}
