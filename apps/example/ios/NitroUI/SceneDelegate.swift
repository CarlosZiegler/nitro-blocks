import NitroOTA
import NitroUIRuntime
import UIKit

final class SceneDelegate: NitroUISceneDelegate {
  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    super.scene(scene, willConnectTo: session, options: connectionOptions)
    confirmPresentation()
  }

  override func sceneDidBecomeActive(_ scene: UIScene) {
    super.sceneDidBecomeActive(scene)
    confirmPresentation()
  }

  private func confirmPresentation() {
    #if !DEBUG
    if window?.isKeyWindow == true {
      NitroOtaRuntime.firstScreenPresented()
    }
    #endif
  }
}
