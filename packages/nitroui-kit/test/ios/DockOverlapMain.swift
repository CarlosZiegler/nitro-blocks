import Foundation

@main
struct DockOverlapMain {
  static func main() {
    let scrolled = dockContentBottomY(DockContentPoint(contentHeight: 1000, contentOffsetY: 200, scrollMinY: 0))
    precondition(scrolled == 800, "content bottom \(scrolled)")
    precondition(dockContentOccludes(contentBottomY: scrolled, barMinY: 700))
    let doubled = 1000.0 - 200.0 - 200.0
    precondition(doubled == 600, "doubled subtraction \(doubled)")
    precondition(dockContentOccludes(contentBottomY: doubled, barMinY: 700) == false)
    let resting = dockContentBottomY(DockContentPoint(contentHeight: 400, contentOffsetY: 0, scrollMinY: 80))
    precondition(resting == 480, "resting bottom \(resting)")
    precondition(dockContentOccludes(contentBottomY: resting, barMinY: 500) == false)
    print("dock overlap ok")
  }
}
