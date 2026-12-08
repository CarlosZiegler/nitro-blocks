import Foundation
import ImageIO
import Vision

// Prints each recognized line. With `--find <text>`, prints the pixel center of the first line that
// equals the text ("x y", origin top left) and exits 1 when no line matches.
let image = URL(fileURLWithPath: CommandLine.arguments[1])
let find = CommandLine.arguments.count == 4 && CommandLine.arguments[2] == "--find" ? CommandLine.arguments[3] : nil
let text = VNRecognizeTextRequest()
text.recognitionLevel = .accurate
try VNImageRequestHandler(url: image).perform([text])
guard let find else {
  for observation in text.results ?? [] {
    if let match = observation.topCandidates(1).first {
      print(match.string)
    }
  }
  exit(0)
}
guard let source = CGImageSourceCreateWithURL(image as CFURL, nil),
  let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
  let width = properties[kCGImagePropertyPixelWidth] as? Double,
  let height = properties[kCGImagePropertyPixelHeight] as? Double
else { exit(2) }
for observation in text.results ?? [] {
  guard observation.topCandidates(1).first?.string == find else { continue }
  let box = observation.boundingBox
  print(Int(box.midX * width), Int((1 - box.midY) * height))
  exit(0)
}
exit(1)
