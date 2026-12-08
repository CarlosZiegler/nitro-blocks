import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import antennaRadiowaves from "../assets/icons/antenna-radiowaves-left-and-right.svg";
import arrowDownCircleFill from "../assets/icons/arrow-down-circle-fill.svg";
import cellularbars from "../assets/icons/cellularbars.svg";
import chartXyaxisLine from "../assets/icons/chart-xyaxis-line.svg";
import clock from "../assets/icons/clock.svg";
import handTapFill from "../assets/icons/hand-tap-fill.svg";
import hourglass from "../assets/icons/hourglass.svg";
import link from "../assets/icons/link.svg";
import moonFill from "../assets/icons/moon-fill.svg";
import rectangleAndTextMagnifyingglass from "../assets/icons/rectangle-and-text-magnifyingglass.svg";
import rectangleOnRectangle from "../assets/icons/rectangle-on-rectangle.svg";
import rectangleSplit2x1 from "../assets/icons/rectangle-split-2x1.svg";
import speedometer from "../assets/icons/speedometer.svg";
import squareGrid2x2Fill from "../assets/icons/square-grid-2x2-fill.svg";
import squareStackFill from "../assets/icons/square-stack-fill.svg";
import textAlignleft from "../assets/icons/text-alignleft.svg";
import textformat from "../assets/icons/textformat.svg";
import walletBifoldFill from "../assets/icons/wallet-bifold-fill.svg";
import wifi from "../assets/icons/wifi.svg";

/**
 * The app's own images for SF Symbols the kit has no Android glyph for. Android has no SF Symbols:
 * a list tile without an image would show no icon. iOS still draws the symbol.
 */
const images: Readonly<Record<string, ImageLoader>> = {
  "antenna.radiowaves.left.and.right": antennaRadiowaves,
  "arrow.down.circle.fill": arrowDownCircleFill,
  "cellularbars": cellularbars,
  "chart.xyaxis.line": chartXyaxisLine,
  "clock": clock,
  "hand.tap.fill": handTapFill,
  "hourglass": hourglass,
  "link": link,
  "moon.fill": moonFill,
  "rectangle.and.text.magnifyingglass": rectangleAndTextMagnifyingglass,
  "rectangle.on.rectangle": rectangleOnRectangle,
  "rectangle.split.2x1": rectangleSplit2x1,
  "speedometer": speedometer,
  "square.grid.2x2.fill": squareGrid2x2Fill,
  "square.stack.fill": squareStackFill,
  "text.alignleft": textAlignleft,
  "textformat": textformat,
  "textformat.size": textformat,
  "wallet.bifold.fill": walletBifoldFill,
  "wifi": wifi,
};

/** The fallback image for an SF Symbol in the example app, for `iconFallback` and `fallback`. */
export function symbolFallback(symbol: string): ImageLoader | undefined {
  return images[symbol];
}
